"""Shorts → original video: only provable links, never a guess."""

import unittest

import shorts_original


def short(video_id="short000001", title="", description="", channel="IVE"):
    return {
        "video_id": video_id,
        "title": title,
        "description": description,
        "channel": channel,
        "duration": 30,
        "shorts": True,
    }


def full(video_id="full0000001", title="", description="", channel="IVE", duration=210):
    return {
        "video_id": video_id,
        "title": title,
        "description": description,
        "channel": channel,
        "duration": duration,
    }


class NormalizeTest(unittest.TestCase):
    def test_shorts_marker_is_not_part_of_the_title(self):
        self.assertEqual(
            shorts_original.normalize_title("IVE - LOVE DIVE #Shorts"),
            shorts_original.normalize_title("IVE - LOVE DIVE"),
        )

    def test_brackets_and_punctuation_fold(self):
        self.assertEqual(
            shorts_original.normalize_title("[4K] IVE (아이브) - 'REBEL HEART'"),
            shorts_original.normalize_title("IVE 아이브 REBEL HEART"),
        )


class DescriptionLinkTest(unittest.TestCase):
    def test_an_explicit_link_wins(self):
        rows = [
            short(description="full: https://www.youtube.com/watch?v=full0000001"),
            full(video_id="full0000001", title="IVE - REBEL HEART"),
        ]
        links = shorts_original.build_links(rows)
        self.assertEqual(links["short000001"]["video_id"], "full0000001")
        self.assertEqual(links["short000001"]["source"], "description")

    def test_a_short_link_in_the_description_is_refused(self):
        rows = [
            short(description="https://www.youtube.com/shorts/other000001"),
            short(video_id="other000001", title="another clip entirely"),
        ]
        self.assertEqual(shorts_original.build_links(rows), {})

    def test_a_link_to_a_video_we_do_not_have_is_refused(self):
        rows = [short(description="https://youtu.be/missing0001")]
        self.assertEqual(shorts_original.build_links(rows), {})


class TitleMatchTest(unittest.TestCase):
    def test_same_title_on_the_same_channel_links(self):
        rows = [
            short(title="IVE - DARE ME / THE FIRST TAKE"),
            full(title="IVE - DARE ME / THE FIRST TAKE"),
        ]
        links = shorts_original.build_links(rows)
        self.assertEqual(links["short000001"]["source"], "title")
        self.assertEqual(links["short000001"]["title"], "IVE - DARE ME / THE FIRST TAKE")

    def test_another_channel_is_not_the_original(self):
        rows = [
            short(title="IVE - DARE ME / THE FIRST TAKE"),
            full(title="IVE - DARE ME / THE FIRST TAKE", channel="somewhere else"),
        ]
        self.assertEqual(shorts_original.build_links(rows), {})

    def test_a_clip_is_not_the_original(self):
        rows = [
            short(title="IVE - DARE ME / THE FIRST TAKE"),
            full(title="IVE - DARE ME / THE FIRST TAKE", duration=45),
        ]
        self.assertEqual(shorts_original.build_links(rows), {})

    def test_a_title_too_short_to_mean_anything_is_ignored(self):
        rows = [short(title="ㅋㅋ"), full(title="ㅋㅋ")]
        self.assertEqual(shorts_original.build_links(rows), {})

    def test_a_short_never_links_to_a_short(self):
        rows = [
            short(title="IVE - DARE ME / THE FIRST TAKE"),
            {**full(title="IVE - DARE ME / THE FIRST TAKE"), "shorts": True},
        ]
        self.assertEqual(shorts_original.build_links(rows), {})


class PayloadTest(unittest.TestCase):
    def test_counts_and_order_are_stable(self):
        rows = [
            short(video_id="b0000000001", title="IVE - DARE ME / THE FIRST TAKE"),
            short(video_id="a0000000001", title="IVE - LOVE DIVE #Shorts"),
            full(video_id="full0000001", title="IVE - DARE ME / THE FIRST TAKE"),
            full(video_id="full0000002", title="IVE - LOVE DIVE"),
        ]
        links = shorts_original.build_links(rows, verified_at="2026-12-25T00:00:00Z")
        payload = shorts_original.build_payload(rows, links)
        self.assertEqual(payload["shorts"], 2)
        self.assertEqual(payload["linked"], 2)
        self.assertEqual(list(payload["links"]), ["a0000000001", "b0000000001"])
        self.assertEqual(payload["links"]["a0000000001"]["verified_at"], "2026-12-25T00:00:00Z")


class DriftTest(unittest.TestCase):
    def test_a_fresh_map_has_no_drift(self):
        rows = [short(video_id="a0000000001", title="IVE - LOVE DIVE"), full(video_id="full0000001", title="IVE - LOVE DIVE")]
        stored = shorts_original.build_payload(rows, shorts_original.build_links(rows))
        fresh = shorts_original.build_payload(rows, shorts_original.build_links(rows))
        self.assertEqual(shorts_original.drift(rows, stored, fresh), [])

    def test_a_link_to_a_removed_video_is_reported(self):
        rows = [short(video_id="a0000000001", title="IVE - LOVE DIVE"), full(video_id="full0000001", title="IVE - LOVE DIVE")]
        stored = shorts_original.build_payload(rows, shorts_original.build_links(rows))
        fresh = shorts_original.build_payload(rows, shorts_original.build_links(rows))
        problems = shorts_original.drift([rows[0]], stored, fresh)
        self.assertTrue(any("not in the archive" in line for line in problems), problems)

    def test_a_link_to_another_short_is_reported(self):
        rows = [short(video_id="a0000000001", title="IVE - LOVE DIVE"), full(video_id="full0000001", title="IVE - LOVE DIVE")]
        stored = shorts_original.build_payload(rows, shorts_original.build_links(rows))
        rows[1]["shorts"] = True
        rows[1]["duration"] = 25
        problems = shorts_original.drift(rows, stored, stored)
        self.assertTrue(any("itself a short" in line for line in problems), problems)

    def test_the_committed_map_matches_the_archive(self):
        import json
        from pathlib import Path

        rows = json.loads((Path(__file__).resolve().parent / "contents.json").read_text(encoding="utf-8"))
        stored = json.loads((Path(__file__).resolve().parent / "data" / "shorts-originals.json").read_text(encoding="utf-8"))
        fresh = shorts_original.build_payload(rows, shorts_original.build_links(rows))
        self.assertEqual(shorts_original.drift(rows, stored, fresh), [],
                         "run shorts_original.py --apply")


class StableRefreshTest(unittest.TestCase):
    def test_an_unchanged_refresh_does_not_rewrite_the_verified_stamp(self):
        import json
        import tempfile
        from pathlib import Path

        rows = [
            short(description="full: https://www.youtube.com/watch?v=full0000001"),
            full(video_id="full0000001", title="IVE - REBEL HEART"),
        ]
        with tempfile.TemporaryDirectory() as folder:
            contents = Path(folder) / "contents.json"
            links = Path(folder) / "links.json"
            contents.write_text(json.dumps(rows), encoding="utf-8")
            shorts_original.main(["--apply", "--contents", str(contents), "--out", str(links)])
            first = links.read_text(encoding="utf-8")
            shorts_original.main(["--apply", "--contents", str(contents), "--out", str(links)])
            second = links.read_text(encoding="utf-8")
        self.assertEqual(first, second, "a timestamp-only refresh must not create a commit")


if __name__ == "__main__":
    unittest.main()
