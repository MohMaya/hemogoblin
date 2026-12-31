"""Exercise release file handling with disposable placeholder files only."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("mac_archive", Path(__file__).with_name("archive-macos.py"))
archive = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive)


class ReleaseFiles(unittest.TestCase):
    def test_unsigned_image_cannot_replace_verified_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            candidate = archive.output_dir(root, "distribution", "1.2.3")
            verified = archive.output_dir(root, "verify", "1.2.3")
            self.assertEqual(candidate, root / "signing" / "1.2.3")
            self.assertEqual(verified, root / "distribution" / "1.2.3")
            self.assertNotEqual(verified, archive.output_dir(root, "verify", "1.2.4"))
            image = root / "example.dmg"
            image.write_bytes(b"first build")
            archive.save_verified_pair(image, verified)
            self.assertEqual((verified / image.name).read_bytes(), b"first build")
            checksum = verified / "example.dmg.sha256"
            original = checksum.read_text()
            self.assertTrue(original.endswith("  example.dmg\n"))
            image.write_bytes(b"first build")
            archive.save_verified_pair(image, verified)
            image.write_bytes(b"different build")
            with self.assertRaises(ValueError):
                archive.save_verified_pair(image, verified)
            self.assertEqual((verified / image.name).read_bytes(), b"first build")
            self.assertEqual(checksum.read_text(), original)


if __name__ == "__main__":
    unittest.main()
