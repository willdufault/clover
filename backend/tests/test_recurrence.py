from collections.abc import Callable
from datetime import date, timedelta

import pytest
from hypothesis import given
from hypothesis import strategies as st

import recurrence
from schema import ENUMS, load_shared
from tests.helpers import changes

REPEAT_CASES = load_shared("test/repeat_cases.json")

TODAY = {"today": "2026-11-25"}
dates = st.dates(min_value=date(2000, 1, 1), max_value=date(2060, 12, 31))


def chain(repeat: str, due: str, today: str, steps: int) -> list:
    repeat_fields = recurrence.repeat_fields(date.fromisoformat(due))
    results = []
    current, now = date.fromisoformat(due), date.fromisoformat(today)
    for _ in range(steps):
        current = recurrence.next_due(
            current, now, repeat, repeat_fields["repeatDay"], repeat_fields["repeatEndOfMonth"]
        )
        results.append(current.isoformat())
        now = current
    return results


@pytest.mark.parametrize("case", REPEAT_CASES, ids=lambda c: f"{c['repeat']}-{c['due']}-{c['today']}")
def test_scenario_matrix(case: dict) -> None:
    assert chain(case["repeat"], case["due"], case["today"], len(case["expected"])) == case["expected"]


@given(dates)
def test_repeat_fields_end_of_month_only_on_last_day(day: date) -> None:
    repeat_fields = recurrence.repeat_fields(day)
    assert repeat_fields["repeatDay"] == day.day
    assert repeat_fields["repeatEndOfMonth"] == ((day + timedelta(days=1)).month != day.month)


@given(dates, dates, st.sampled_from(ENUMS["repeats"]), dates)
def test_next_due_properties(due: date, today: date, repeat: str, reference_date: date) -> None:
    repeat_fields = recurrence.repeat_fields(reference_date)
    repeat_day, end_of_month = repeat_fields["repeatDay"], repeat_fields["repeatEndOfMonth"]
    result = recurrence.next_due(due, today, repeat, repeat_day, end_of_month)
    assert result > today
    assert result > due
    latest = max(today, due)
    if repeat == "daily":
        assert result <= latest + timedelta(days=1)
    if repeat == "weekly":
        assert result.weekday() == due.weekday()
        assert result <= latest + timedelta(weeks=1)
    if repeat == "monthly":
        length = recurrence.month_length(result.year, result.month)
        assert result.day == (length if end_of_month else min(repeat_day, length))


def recurring(call: Callable, repeat: str = "weekly", due: str = "2026-11-23") -> dict:
    return call("POST /tasks", {"title": "T", "due": due, "repeat": repeat, "order": 0})[1]["tasks"][0]


def test_done_advances_recurring_task(call: Callable) -> None:
    task = recurring(call, "monthly", "2026-10-31")
    done = call("POST /steps", {"title": "A", "taskId": task["id"], "stage": "done", "order": 0})[1]["steps"][0]
    cancelled = call("POST /steps", {"title": "B", "taskId": task["id"], "stage": "cancelled", "order": 1})[1]["steps"][
        0
    ]
    other = call("POST /tasks", {"title": "O", "order": 0})[1]["tasks"][0]
    other_step = call("POST /steps", {"title": "C", "taskId": other["id"], "stage": "done", "order": 0})[1]["steps"][0]
    status, updated = call("PATCH /tasks", [{"id": task["id"], "stage": "done"}], query={"today": "2027-02-10"})
    assert (task["repeatDay"], task["repeatEndOfMonth"]) == (31, True)
    assert (status, updated) == (
        200,
        changes(
            tasks=[{**task, "due": "2027-02-28", "stage": "open"}],
            steps=[{**done, "stage": "open"}, {**cancelled, "stage": "open"}],
        ),
    )
    assert call("GET /data")[1]["steps"] == [
        {**done, "stage": "open"},
        {**cancelled, "stage": "open"},
        other_step,
    ]


def test_clamped_month_returns_to_repeat_day(call: Callable) -> None:
    task = recurring(call, "monthly", "2027-01-30")
    first = call("PATCH /tasks", [{"id": task["id"], "stage": "done"}], query={"today": "2027-01-30"})[1]["tasks"][0]
    second = call("PATCH /tasks", [{"id": task["id"], "stage": "done"}], query={"today": "2027-02-28"})[1]["tasks"][0]
    assert (first["due"], second["due"]) == ("2027-02-28", "2027-03-30")


def test_done_on_non_recurring_task_is_unchanged(call: Callable) -> None:
    task = call("POST /tasks", {"title": "T", "due": "2026-11-23", "order": 0})[1]["tasks"][0]
    step = call("POST /steps", {"title": "S", "taskId": task["id"], "stage": "done", "order": 0})[1]["steps"][0]
    assert call("PATCH /tasks", [{"id": task["id"], "stage": "done"}]) == (
        200,
        changes(tasks=[{**task, "stage": "done"}]),
    )
    assert call("GET /data")[1]["steps"] == [step]


def test_cancelled_does_not_advance(call: Callable) -> None:
    task = recurring(call)
    status, updated = call("PATCH /tasks", [{"id": task["id"], "stage": "cancelled"}], query=TODAY)
    assert (status, updated) == (200, changes(tasks=[{**task, "stage": "cancelled"}]))


def test_repeat_requires_due(call: Callable) -> None:
    task = call("POST /tasks", {"title": "T", "order": 0})[1]["tasks"][0]
    error = (400, {"error": "Repeat requires a due date"})
    assert call("PATCH /tasks", [{"id": task["id"], "repeat": "daily"}]) == error
    assert call("POST /tasks", {"title": "T", "repeat": "daily", "order": 0}) == error
    recurring_task = recurring(call)
    assert call("PATCH /tasks", [{"id": recurring_task["id"], "due": None, "repeat": "daily"}]) == error


def test_clearing_due_clears_repeat(call: Callable) -> None:
    task = recurring(call)
    cleared = {"due": None, "repeat": None, "repeatDay": None, "repeatEndOfMonth": None}
    assert call("PATCH /tasks", [{"id": task["id"], "due": None}]) == (200, changes(tasks=[{**task, **cleared}]))


def test_clearing_repeat_clears_repeat_fields(call: Callable) -> None:
    task = recurring(call)
    cleared = {"repeat": None, "repeatDay": None, "repeatEndOfMonth": None}
    assert call("PATCH /tasks", [{"id": task["id"], "repeat": None}]) == (200, changes(tasks=[{**task, **cleared}]))
    assert call("GET /data")[1]["tasks"] == [{**task, **cleared}]


def test_setting_due_rederives_repeat_fields(call: Callable) -> None:
    task = recurring(call, "monthly", "2027-01-15")
    assert call("PATCH /tasks", [{"id": task["id"], "due": "2027-04-30"}])[1] == changes(
        tasks=[{**task, "due": "2027-04-30", "repeatDay": 30, "repeatEndOfMonth": True}]
    )
    plain = call("POST /tasks", {"title": "P", "due": "2027-02-28", "order": 0})[1]["tasks"][0]
    assert call("PATCH /tasks", [{"id": plain["id"], "repeat": "monthly"}])[1] == changes(
        tasks=[{**plain, "repeat": "monthly", "repeatDay": 28, "repeatEndOfMonth": True}]
    )


def test_repeat_fields_survive_reload(call: Callable) -> None:
    task = recurring(call, "monthly", "2027-01-31")
    assert call("GET /data")[1]["tasks"] == [task]


@pytest.mark.parametrize("query", [None, {}, {"today": "tomorrow"}, {"today": "20261125"}])
def test_completing_recurring_task_needs_valid_today(call: Callable, query: dict | None) -> None:
    task = recurring(call)
    assert call("PATCH /tasks", [{"id": task["id"], "stage": "done"}], query=query) == (
        400,
        {"error": "Invalid today"},
    )


@pytest.mark.parametrize("field", ["repeatDay", "repeatEndOfMonth"])
def test_client_cannot_set_repeat_fields(call: Callable, field: str) -> None:
    task = recurring(call)
    assert call("PATCH /tasks", [{"id": task["id"], field: 1}]) == (400, {"error": f"Unknown field: {field}"})
    assert call("POST /tasks", {"title": "T", field: 1, "order": 0})[0] == 400


def test_bulk_done_mixed_tasks(call: Callable) -> None:
    daily = recurring(call, "daily", "2026-11-23")
    weekly = recurring(call, "weekly", "2026-11-23")
    plain = call("POST /tasks", {"title": "P", "due": "2026-11-23", "order": 0})[1]["tasks"][0]
    body = [{"id": t["id"], "stage": "done"} for t in (daily, weekly, plain)]
    assert call("PATCH /tasks", body, query=TODAY) == (
        200,
        changes(
            tasks=[
                {**daily, "due": "2026-11-26", "stage": "open"},
                {**weekly, "due": "2026-11-30", "stage": "open"},
                {**plain, "stage": "done"},
            ]
        ),
    )


def test_bulk_done_reopens_all_steps(call: Callable) -> None:
    tasks = [recurring(call) for _ in range(10)]
    steps = [
        call("POST /steps", {"title": f"S{i}", "taskId": task["id"], "stage": "done", "order": i})[1]["steps"][0]
        for task in tasks
        for i in range(10)
    ]
    body = [{"id": t["id"], "stage": "done"} for t in tasks]
    reopened = [{**step, "stage": "open"} for step in steps]
    assert call("PATCH /tasks", body, query=TODAY)[1]["steps"] == reopened
    assert call("GET /data")[1]["steps"] == reopened
