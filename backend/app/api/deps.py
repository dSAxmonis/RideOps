import logging
from dataclasses import dataclass
from threading import Lock, Thread

from fastapi import Request

from app.config import Settings
from app.repositories.backlog import BacklogRepository
from app.repositories.decisions import DecisionRepository
from app.repositories.tickets import TicketRepository
from app.services.ai_assist import GroqClient, LlmClient
from app.services.backtest import run_backtest
from app.services.ingest import load_tickets
from app.services.masking import NameMasker
from app.services.metrics import weekly_metrics
from app.services.retrieval import KnowledgeBase

logger = logging.getLogger(__name__)


class ReportNotReady(Exception):
    """A background report is still being computed."""


@dataclass(slots=True)
class DataContext:
    tickets: TicketRepository
    knowledge: KnowledgeBase
    masker: NameMasker | None = None

    def scrub(self, text: str | None) -> str | None:
        if text is None or self.masker is None:
            return text
        return self.masker.scrub(text)

    def scrub_evidence(self, evidence: dict[str, str] | None) -> dict[str, str] | None:
        if evidence is None:
            return None
        return {key: self.scrub(proof) for key, proof in evidence.items()}


class AppState:
    """Loads ticket data on first use and caches derived reports."""

    def __init__(self, settings: Settings, decisions: DecisionRepository) -> None:
        self.settings = settings
        self.decisions = decisions
        self.backlog = BacklogRepository(decisions.engine)
        self._data: DataContext | None = None
        self._weekly: dict[str, object] | None = None
        self._backtest: dict[str, object] | None = None
        self._lock = Lock()
        self._report_lock = Lock()
        self._backtest_lock = Lock()
        self._warm_lock = Lock()
        self._warm_thread: Thread | None = None
        self.llm: LlmClient | None = None
        if settings.groq_api_key is not None and settings.groq_api_key.get_secret_value():
            self.llm = GroqClient(
                settings.groq_api_key.get_secret_value(),
                settings.groq_model,
                settings.ai_timeout_seconds,
            )

    @property
    def data(self) -> DataContext:
        with self._lock:
            if self._data is None:
                records = load_tickets(self.settings.data_path)
                masker = NameMasker.from_tickets(records) if self.settings.mask_names else None
                if masker:
                    records = [masker.apply(record) for record in records]
                self._data = DataContext(TicketRepository(records), KnowledgeBase(records), masker)
            return self._data

    def weekly(self) -> dict[str, object]:
        data = self.data
        with self._report_lock:
            if self._weekly is None:
                self._weekly = weekly_metrics(data.tickets.all)
            return self._weekly

    def backtest(self) -> dict[str, object]:
        if self._backtest is not None:
            return self._backtest
        if self.settings.warm_reports:
            self.warm_backtest()
            raise ReportNotReady
        with self._backtest_lock:
            if self._backtest is None:
                self._compute_backtest()
            return self._backtest

    def warm_backtest(self) -> None:
        """Replay in the background so slow hosts can keep serving requests."""
        with self._warm_lock:
            if self._backtest is not None or self._warm_thread is not None:
                return
            self._warm_thread = Thread(target=self._warm, name="backtest-warmup", daemon=True)
            self._warm_thread.start()

    def _warm(self) -> None:
        try:
            with self._backtest_lock:
                if self._backtest is None:
                    self._compute_backtest()
        except Exception:
            logger.exception("Backtest warmup failed")
        finally:
            with self._warm_lock:
                self._warm_thread = None

    def _compute_backtest(self) -> None:
        data = self.data
        self._backtest = run_backtest(data.tickets.all, data.knowledge)


def get_state(request: Request) -> AppState:
    return request.app.state.container
