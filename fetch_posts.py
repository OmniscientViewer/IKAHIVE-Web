"""Fetch official YouTube community notices into notices.json, then rebuild catalog."""

from fetch_notices import sync_notices
from unified import rebuild_catalog


def main() -> None:
    sync_notices()
    rebuild_catalog()


if __name__ == "__main__":
    main()
