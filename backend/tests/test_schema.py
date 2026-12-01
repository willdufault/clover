import json
from datetime import date

import pytest
from hypothesis import given
from hypothesis import strategies as st

import schema
from tests.helpers import json_values, try_validate

field_sets = st.sampled_from([schema.LIST_FIELDS, schema.TASK_FIELDS, schema.STEP_FIELDS, schema.STEP_EDITABLE_FIELDS])
field_names = sorted({*schema.LIST_FIELDS, *schema.TASK_FIELDS, *schema.STEP_FIELDS})
STAGES = schema.ENUMS["stages"]
PRIORITIES = schema.ENUMS["priorities"]
REPEAT_FREQUENCIES = schema.ENUMS["repeat_frequencies"]
field_values = st.one_of(
    st.text(),
    st.booleans(),
    st.none(),
    st.dates().map(date.isoformat),
    st.sampled_from(STAGES + PRIORITIES + REPEAT_FREQUENCIES),
    st.integers(),
    json_values,
)
id_lists = st.lists(st.uuids().map(str), min_size=1, max_size=schema.BATCH_MAX + 1)
patches = st.lists(
    st.builds(
        lambda patch_id, patch_fields: {**patch_fields, "id": patch_id},
        st.uuids().map(str),
        st.dictionaries(st.sampled_from(field_names), field_values),
    ),
    min_size=1,
    max_size=5,
)
checks = {
    "name": lambda value: isinstance(value, str) and value.strip() != "" and len(value) <= schema.LIST_NAME_MAX,
    "title": lambda value: isinstance(value, str) and value.strip() != "" and len(value) <= schema.TITLE_MAX,
    "stage": lambda value: value in STAGES,
    "priority": lambda value: value in PRIORITIES,
    "repeat": lambda value: value is None or value in REPEAT_FREQUENCIES,
    "due": lambda value: value is None or date.fromisoformat(value).isoformat() == value,
    "isAddedToToday": lambda value: isinstance(value, bool),
    "listId": lambda value: value is None or isinstance(value, str),
    "taskId": lambda value: isinstance(value, str),
    "order": lambda value: type(value) is int and -(2**31) <= value < 2**31,
}


@given(st.one_of(json_values, id_lists))
def test_check_ids_accepts_only_unique_string_batches(ids: object) -> None:
    is_ok, _ = try_validate(schema.check_ids, ids)
    if not is_ok:
        return

    assert isinstance(ids, list)
    assert 1 <= len(ids) <= schema.BATCH_MAX
    assert all(isinstance(item_id, str) for item_id in ids)
    assert len(set(ids)) == len(ids)


@given(field_sets, st.one_of(json_values, patches))
def test_parse_patches_returns_valid_patches_or_400(fields: dict, value: object) -> None:
    is_ok, result = try_validate(schema.parse_patches, {"body": json.dumps(value)}, fields)
    if not is_ok:
        return

    assert isinstance(value, list)
    assert result == [
        (patch["id"], {key: field_value for key, field_value in patch.items() if key != "id"}) for patch in value
    ]
    for _, data in result:
        assert set(data) <= set(fields)
        assert all(checks[key](field_value) for key, field_value in data.items())


@given(
    field_sets.flatmap(
        lambda fields: st.tuples(
            st.just(fields), st.dictionaries(st.sampled_from(sorted(fields)) | st.text(), field_values)
        )
    ),
    st.booleans(),
)
def test_validate_returns_valid_data_or_400(case: tuple, is_partial: bool) -> None:
    fields, body = case
    is_ok, data = try_validate(schema.validate, fields, body, is_partial=is_partial)
    if not is_ok:
        return

    assert set(body) <= set(data) <= set(fields)
    if not is_partial:
        assert set(data) == set(fields)
    for name, value in body.items():
        assert data[name] == value
        assert checks[name](value)


@given(st.sampled_from(["name", "title"]), st.text())
def test_text_fields_respect_limits(name: str, value: str) -> None:
    fields = schema.LIST_FIELDS if name == "name" else schema.TASK_FIELDS
    is_ok, _ = try_validate(schema.validate, fields, {name: value}, is_partial=True)

    if is_ok:
        assert value.strip() != ""
        assert len(value) <= (schema.LIST_NAME_MAX if name == "name" else schema.TITLE_MAX)


@given(field_values)
def test_optional_date_accepts_only_iso_dates(value: object) -> None:
    if schema.is_optional_date(value) and value is not None:
        assert isinstance(value, str)
        assert len(value) == 10
        assert date.fromisoformat(value).isoformat() == value


@given(st.dates())
def test_optional_date_accepts_every_date(value: date) -> None:
    assert schema.is_optional_date(value.isoformat())


@pytest.mark.parametrize("value", ["20240101", "2024-1-1", "2024-02-30"])
def test_optional_date_rejects_non_iso(value: str) -> None:
    assert not schema.is_optional_date(value)
