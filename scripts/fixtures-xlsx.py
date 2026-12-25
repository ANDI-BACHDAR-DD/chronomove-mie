"""Writes test/fixtures/tracks.xlsx with openpyxl, so that the reader is tried on a workbook it did not write itself."""
from datetime import date, datetime, time
from pathlib import Path
from openpyxl import Workbook

book = Workbook()
cover = book.active
cover.title = "Cover"
cover["A1"] = "Tracks of March"
data = book.create_sheet("Data & time")
data.append(["Nama", "Tanggal", "Jam", "Lintang", "Bujur", "Catatan"])
data.append(["Sari <1>", date(2026, 3, 2), time(7, 15, 30), -7.7956, 110.3695, None])
data.append(["Budi", date(2026, 3, 2), time(8, 0), -7.8, 110.37, "naïve"])
other = book.create_sheet("Other")
other.append(["when", "n"])
other.append([datetime(2026, 12, 31, 23, 59, 59), 5])
book.save(Path(__file__).parent.parent / "test/fixtures/tracks.xlsx")
