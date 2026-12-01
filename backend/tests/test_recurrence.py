import json
from collections.abc import Callable
from datetime import date, timedelta
from pathlib import Path

import pytest
from hypothesis import given
from hypothesis import strategies as st

import recurrence
from handlers import build_changes
from schema import ENUMS
from tests.helpers import create_item

REPEAT_CASES = json.loads((Path(__file__).parent / "repeat_cases.json").read_text())["cases"]

TODAY_QUERY = {"today": "2026-11-25"}
dates = st.dates(min_value=date(2000, 1, 1), max_value=date(2060, 12, 31))


def compute_due_chain(repeat: str, due: str, today: str, count: int) -> list:
    derived = recurrence.derive_repeat_fields(date.fromisoformat(due))
    results = []
    current, now = date.fromisoformat(due), date.fromisoformat(today)

    for _ in range(count):
        current = recurrence.compute_next_due(current, now, repeat, derived["repeatDay"], derived["isRepeatEndOfMonth"])
        results.append(current.isoformat())
        now = current

    return results


@pytest.mark.parametrize("case", REPEAT_CASES, ids=lambda case: f"{case['repeat']}-{case['due']}-{case['today']}")
def test_next_due_matches_shared_cases(case: dict) -> None:
    assert compute_due_chain(case["repeat"], case["due"], case["today"], len(case["expected"])) == case["expected"]


@given(dates, dates, st.sampled_from(ENUMS["repeat_frequencies"]), dates)
def test_next_due_properties(due: date, today: date, repeat: str, reference_date: date) -> None:
    derived = recurrence.derive_repeat_fields(reference_date)
    repeat_day, is_end_of_month = derived["repeatDay"], derived["isRepeatEndOfMonth"]
    result = recurrence.compute_next_due(due, today, repeat, repeat_day, is_end_of_month)

    assert result > today
    assert result > due

    latest = max(today, due)
    if repeat == "daily":
        assert result <= latest + timedelta(days=1)
    if repeat == "weekly":
        assert result.weekday() == due.weekday()
        assert result <= latest + timedelta(weeks=1)
    if repeat == "monthly":
        length = recurrence.get_month_length(result.year, result.month)
        assert result.day == (length if is_end_of_month else min(repeat_day, length))


def create_recurring_task(call: Callable, repeat: str = "weekly", due: str = "2026-11-23") -> dict:
    return create_item(call, "POST /tasks", {"title": "T", "due": due, "repeat": repeat, "order": 0})


def test_done_advances_recurring_task(call: Callable) -> None:
    task = create_recurring_task(call, "monthly", "2026-10-31")
    done = create_item(call, "POST /steps", {"title": "A", "taskId": task["id"], "stage": "done", "order": 0})
    cancelled = call("POST /steps", {"title": "B", "taskId": task["id"], "stage": "cancelled", "order": 1})[1]["steps"][
        0
    ]

    status, updated = call("PATCH /tasks", [{"id": task["id"], "stage": "done"}], query={"today": "2027-02-10"})

    assert (status, updated) == (
        200,
        build_changes(
            tasks=[{**task, "due": "2027-02-28", "stage": "open"}],
            steps=[{**done, "stage": "open"}, {**cancelled, "stage": "open"}],
        ),
    )
    assert call("GET /data")[1]["steps"] == [{**done, "stage": "open"}, {**cancelled, "stage": "open"}]


def test_repeat_requires_due(call: Callable) -> None:
    task = create_item(call, "POST /tasks", {"title": "T", "order": 0})
    error = (400, {"error": "Repeat requires a due date"})

    assert call("PATCH /tasks", [{"id": task["id"], "repeat": "daily"}]) == error
    assert call("POST /tasks", {"title": "T", "repeat": "daily", "order": 0}) == error


def test_clearing_due_clears_repeat(call: Callable) -> None:
    task = create_recurring_task(call)
    cleared = {"due": None, "repeat": None, "repeatDay": None, "isRepeatEndOfMonth": None}

    assert call("PATCH /tasks", [{"id": task["id"], "due": None}]) == (200, build_changes(tasks=[{**task, **cleared}]))


def test_clearing_repeat_clears_repeat_fields(call: Callable) -> None:
    task = create_recurring_task(call)
    cleared = {"repeat": None, "repeatDay": None, "isRepeatEndOfMonth": None}

    assert call("PATCH /tasks", [{"id": task["id"], "repeat": None}]) == (
        200,
        build_changes(tasks=[{**task, **cleared}]),
    )


def test_setting_due_rederives_repeat_fields(call: Callable) -> None:
    task = create_recurring_task(call, "monthly", "2027-01-15")

    assert call("PATCH /tasks", [{"id": task["id"], "due": "2027-04-30"}])[1] == build_changes(
        tasks=[{**task, "due": "2027-04-30", "repeatDay": 30, "isRepeatEndOfMonth": True}]
    )

    plain = create_item(call, "POST /tasks", {"title": "P", "due": "2027-02-28", "order": 0})

    assert call("PATCH /tasks", [{"id": plain["id"], "repeat": "monthly"}])[1] == build_changes(
        tasks=[{**plain, "repeat": "monthly", "repeatDay": 28, "isRepeatEndOfMonth": True}]
    )


@pytest.mark.parametrize("query", [None, {"today": "tomorrow"}])
def test_completing_recurring_task_needs_valid_today(call: Callable, query: dict | None) -> None:
    task = create_recurring_task(call)
    assert call("PATCH /tasks", [{"id": task["id"], "stage": "done"}], query=query) == (
        400,
        {"error": "Invalid today"},
    )


def test_client_cannot_set_repeat_fields(call: Callable) -> None:
    task = create_recurring_task(call)
    assert call("PATCH /tasks", [{"id": task["id"], "repeatDay": 1}]) == (400, {"error": "Unknown field: repeatDay"})


def test_bulk_done_mixed_tasks(call: Callable) -> None:
    daily = create_recurring_task(call, "daily", "2026-11-23")
    weekly = create_recurring_task(call, "weekly", "2026-11-23")
    cancelled = create_recurring_task(call)
    plain = create_item(call, "POST /tasks", {"title": "P", "due": "2026-11-23", "order": 0})
    plain_step = create_item(call, "POST /steps", {"title": "S", "taskId": plain["id"], "stage": "done", "order": 0})

    body = [
        *[{"id": task["id"], "stage": "done"} for task in (daily, weekly, plain)],
        {"id": cancelled["id"], "stage": "cancelled"},
    ]
    assert call("PATCH /tasks", body, query=TODAY_QUERY) == (
        200,
        build_changes(
            tasks=[
                {**daily, "due": "2026-11-26", "stage": "open"},
                {**weekly, "due": "2026-11-30", "stage": "open"},
                {**plain, "stage": "done"},
                {**cancelled, "stage": "cancelled"},
            ]
        ),
    )
    assert call("GET /data")[1]["steps"] == [plain_step]


def test_bulk_done_reopens_all_steps(call: Callable) -> None:
    tasks = [create_recurring_task(call) for _ in range(10)]
    steps = [
        create_item(call, "POST /steps", {"title": f"S{index}", "taskId": task["id"], "stage": "done", "order": index})
        for task in tasks
        for index in range(10)
    ]

    body = [{"id": task["id"], "stage": "done"} for task in tasks]
    reopened = [{**step, "stage": "open"} for step in steps]

    assert call("PATCH /tasks", body, query=TODAY_QUERY)[1]["steps"] == reopened
    assert call("GET /data")[1]["steps"] == reopened
