import argparse
from collections import defaultdict

import boto3
from botocore.client import BaseClient
from mypy_boto3_dynamodb.service_resource import Table

GOOGLE_STATUS = "EXTERNAL_PROVIDER"


def scan_keys(table: Table) -> list[dict]:
    pages = table.meta.client.get_paginator("scan").paginate(
        TableName=table.name, ProjectionExpression="PK, SK", ConsistentRead=True
    )

    return [key for page in pages for key in page["Items"]]


def list_users(client: BaseClient, user_pool_id: str) -> list[dict]:
    pages = client.get_paginator("list_users").paginate(UserPoolId=user_pool_id)

    return [user for page in pages for user in page["Users"]]


def get_attribute(user: dict, name: str) -> str:
    return next((a["Value"] for a in user["Attributes"] if a["Name"] == name), "")


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--user-pool-id", required=True)
    parser.add_argument("--table-name", default="clover-tasks")
    parser.add_argument("--region", default="us-east-1")
    parser.add_argument("--no-dry-run", action="store_true")
    options = parser.parse_args(arguments)

    print("🔥 Mode: DELETING" if options.no_dry_run else "🔍 Mode: DRY RUN")

    table = boto3.resource("dynamodb", region_name=options.region).Table(options.table_name)
    client = boto3.client("cognito-idp", region_name=options.region)
    keys = scan_keys(table)
    users = list_users(client, options.user_pool_id)

    google_subs = {get_attribute(user, "sub") for user in users if user["UserStatus"] == GOOGLE_STATUS}
    old_users = [user for user in users if user["UserStatus"] != GOOGLE_STATUS]

    old_keys_by_user_id = defaultdict(list)
    for key in keys:
        if key["PK"] not in google_subs:
            old_keys_by_user_id[key["PK"]].append(key)

    verb = "Deleted" if options.no_dry_run else "Would have deleted"

    for user_id, old_keys in old_keys_by_user_id.items():
        if options.no_dry_run:
            with table.batch_writer() as batch:
                for key in old_keys:
                    batch.delete_item(Key=key)

        print(f"🧹 {verb} PK {user_id}: {len(old_keys)} items")

    for user in old_users:
        if options.no_dry_run:
            client.admin_delete_user(UserPoolId=options.user_pool_id, Username=user["Username"])

        print(f"👤 {verb} user {get_attribute(user, 'email')} ({user['Username']})")

    summary = f"{len(old_keys_by_user_id)} PKs and {len(old_users)} users"

    if options.no_dry_run:
        print(f"✅ Done: deleted {summary}.")
    else:
        print(f"✅ Dry run done: would have deleted {summary}. Pass --no-dry-run to delete.")


if __name__ == "__main__":
    main()
