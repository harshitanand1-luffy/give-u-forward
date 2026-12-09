import argparse
import secrets

from app.database import connect, initialize_database
from app.security import hash_secret


def main() -> None:
    parser = argparse.ArgumentParser(description="Manage Give U Forward access invites")
    subparsers = parser.add_subparsers(dest="command", required=True)
    invite_parser = subparsers.add_parser("create-invite", help="Create a single-use invite key")
    invite_parser.add_argument("--role", choices=("ngo", "admin"), required=True)
    args = parser.parse_args()

    initialize_database()
    key = secrets.token_urlsafe(32)
    with connect() as connection:
        connection.execute(
            "INSERT INTO invite_keys(key_hash, role) VALUES (?, ?)",
            (hash_secret(key), args.role),
        )
    print(f"One-time {args.role} invite key (copy it now):\n{key}")


if __name__ == "__main__":
    main()
