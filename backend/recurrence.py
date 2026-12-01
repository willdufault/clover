import calendar
from datetime import date, timedelta


def get_month_length(year: int, month: int) -> int:
    return calendar.monthrange(year, month)[1]


def derive_repeat_fields(due: date) -> dict:
    return {"repeatDay": due.day, "isRepeatEndOfMonth": due.day == get_month_length(due.year, due.month)}


def advance_month(current: date, repeat_day: int, is_end_of_month: bool) -> date:
    year, month = (current.year + 1, 1) if current.month == 12 else (current.year, current.month + 1)
    length = get_month_length(year, month)
    return date(year, month, length if is_end_of_month else min(repeat_day, length))


def advance_once(current: date, repeat: str, repeat_day: int, is_end_of_month: bool) -> date:
    if repeat == "daily":
        return current + timedelta(days=1)
    if repeat == "weekly":
        return current + timedelta(weeks=1)
    return advance_month(current, repeat_day, is_end_of_month)


def compute_next_due(due: date, today: date, repeat: str, repeat_day: int, is_end_of_month: bool) -> date:
    following = advance_once(due, repeat, repeat_day, is_end_of_month)
    while following <= today:
        following = advance_once(following, repeat, repeat_day, is_end_of_month)
    return following
