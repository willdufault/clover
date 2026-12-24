import boto3
import pytest
from moto.cognitoidp.models import cognitoidp_backends
from moto.core import DEFAULT_ACCOUNT_ID
from mypy_boto3_dynamodb.service_resource import Table

from scripts import delete_password_accounts


@pytest.fixture
def user_pool_id(mock_table: Table) -> str:
    return boto3.client("cognito-idp").create_user_pool(PoolName="test")["UserPool"]["Id"]


def create_user(user_pool_id: str, username: str, status: str | None = None) -> str:
    user = boto3.client("cognito-idp").admin_create_user(
        UserPoolId=user_pool_id,
        Username=username,
        UserAttributes=[{"Name": "email", "Value": f"{username}@example.com"}],
    )["User"]

    if status:
        cognitoidp_backends[DEFAULT_ACCOUNT_ID]["us-east-1"].user_pools[user_pool_id].users[username].status = status

    return next(a["Value"] for a in user["Attributes"] if a["Name"] == "sub")


def seed(mock_table: Table, user_pool_id: str) -> str:
    google_sub = create_user(user_pool_id, "google_1", "EXTERNAL_PROVIDER")
    password_sub = create_user(user_pool_id, "old-user")

    for user_id in (google_sub, password_sub, "orphan"):
        mock_table.put_item(Item={"PK": user_id, "SK": "META"})
        mock_table.put_item(Item={"PK": user_id, "SK": "LIST#1"})

    return google_sub


def run(user_pool_id: str, *flags: str) -> None:
    delete_password_accounts.main(["--user-pool-id", user_pool_id, "--table-name", "test", *flags])


def get_usernames(user_pool_id: str) -> list[str]:
    return sorted(u["Username"] for u in boto3.client("cognito-idp").list_users(UserPoolId=user_pool_id)["Users"])


def test_dry_run_deletes_nothing(mock_table: Table, user_pool_id: str, capsys: pytest.CaptureFixture) -> None:
    seed(mock_table, user_pool_id)

    run(user_pool_id)

    output = capsys.readouterr().out
    lines = output.splitlines()
    assert lines[0] == "🔍 Mode: DRY RUN"
    assert "🧹 Would have deleted PK orphan: 2 items" in lines
    assert "👤 Would have deleted user old-user@example.com (old-user)" in lines
    assert lines[-1] == "✅ Dry run done: would have deleted 2 PKs and 1 users. Pass --no-dry-run to delete."
    assert "google_1" not in output
    assert len(mock_table.scan()["Items"]) == 6
    assert get_usernames(user_pool_id) == ["google_1", "old-user"]


def test_no_dry_run_deletes_only_old_data_and_users(
    mock_table: Table, user_pool_id: str, capsys: pytest.CaptureFixture
) -> None:
    google_sub = seed(mock_table, user_pool_id)

    run(user_pool_id, "--no-dry-run")

    lines = capsys.readouterr().out.splitlines()
    assert lines[0] == "🔥 Mode: DELETING"
    assert "🧹 Deleted PK orphan: 2 items" in lines
    assert "👤 Deleted user old-user@example.com (old-user)" in lines
    assert lines[-1] == "✅ Done: deleted 2 PKs and 1 users."
    assert [(i["PK"], i["SK"]) for i in mock_table.scan()["Items"]] == [(google_sub, "LIST#1"), (google_sub, "META")]
    assert get_usernames(user_pool_id) == ["google_1"]
