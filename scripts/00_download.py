"""Step 0: download the public CarDekho 'Vehicle dataset' (Car details v3.csv).

Original: https://www.kaggle.com/datasets/nehalbirla/vehicle-dataset-from-cardekho
Licence : Open Database License (ODbL) for the database, Database Contents License (DbCL) for contents.
Kaggle needs a login, so we pull the identical public mirror on GitHub and check its SHA-256.
"""
from pathlib import Path
import hashlib
import urllib.request

URL = "https://raw.githubusercontent.com/Rishabh-Gup12/Car-price-Prediction/main/Car%20details%20v3.csv"
SHA256 = "1b2a30b2f36fd246366773fe5375399692f1a113890ad2a6d464b8c8deaadadb"
DEST = Path(__file__).resolve().parents[1] / "data" / "raw" / "car_details_v3.csv"

if __name__ == "__main__":
    DEST.parent.mkdir(parents=True, exist_ok=True)
    if not DEST.exists():
        urllib.request.urlretrieve(URL, DEST)
    digest = hashlib.sha256(DEST.read_bytes()).hexdigest()
    assert digest == SHA256, f"checksum mismatch: {digest}"
    print(f"ok {DEST} ({DEST.stat().st_size:,} bytes, sha256 verified)")
