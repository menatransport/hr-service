"""ดึง Turnover รายเดือนปีก่อน ๆ (ระบบไม่มีฐานพนักงานย้อนหลัง) จากชีต SUMMARY ของไฟล์ Turnover (HR ส่วนกลาง) → `turnover-report-data.ts` (ตัวเลขอื่นคิดจากทะเบียน)"""
import json, os, sys, warnings

import openpyxl

warnings.filterwarnings("ignore")

SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Downloads/Turnover_Data_Final (version 1).xlsx")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "recruitment", "_lib", "dashboard", "turnover-report-data.ts")

wb = openpyxl.load_workbook(SRC, data_only=True, read_only=True)
ws = wb["SUMMARY"]
R = {i: list(r) for i, r in enumerate(ws.iter_rows(values_only=True), 1)}


def num(v, nd=4):
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return round(float(v), nd) if isinstance(v, float) else v
    return None


def cell(r, c):
    row = R.get(r, [])
    return row[c] if c < len(row) else None


def name(r):
    return str(cell(r, 1)).strip()


data = {
    # Turnover รายเดือนทุกประเภทรถ ปี 2567–2569 (V11:AI13) — ระบบไม่มีฐานพนักงานย้อนหลัง
    "yearly": [
        {"year": str(cell(r, 21)).replace("ปี ", ""), "months": [num(cell(r, c)) for c in range(22, 34)], "avg": num(cell(r, 35))}
        for r in (11, 12, 13)
    ],
}


def ser(v, depth=0):
    """อ็อบเจ็กต์ชั้นบนขึ้นบรรทัดใหม่ · แถวข้อมูล (dict ที่ไม่มี list ของ dict) อยู่บรรทัดเดียว"""
    pad = "  " * (depth + 1)
    if isinstance(v, dict) and any(isinstance(x, (dict, list)) and x and isinstance((x if isinstance(x, list) else list(x.values()))[0], (dict, list)) for x in v.values()):
        return "{\n" + ",\n".join(f"{pad}{k}: {ser(x, depth + 1)}" for k, x in v.items()) + ",\n" + "  " * depth + "}"
    if isinstance(v, list) and v and isinstance(v[0], dict):
        return "[\n" + ",\n".join(pad + ser(x, depth + 1) for x in v) + ",\n" + "  " * depth + "]"
    if isinstance(v, dict):
        return "{ " + ", ".join(f"{k}: {ser(x, depth)}" for k, x in v.items()) + " }"
    if isinstance(v, list):
        return "[" + ", ".join(ser(x, depth) for x in v) + "]"
    return json.dumps(v, ensure_ascii=False)


body = ser(data)
with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    f.write(
        "/**\n"
        " * GENERATED — ส่วนที่ระบบไม่มี จากชีต SUMMARY ของ `Turnover_Data_Final` (HR ส่วนกลาง)\n"
        " * อย่าแก้มือ: ได้ไฟล์ใหม่ → `python scripts/turnover-report-extract.py \"<path xlsx>\"` · ชนิด `TrFileData` ใน `turnover-report.ts`\n"
        " * Turnover รายเดือนปี 2567–2569 (V11:AI13) · % เป็นสัดส่วน (0.07 = 7%) · `null` = ไม่มีข้อมูล\n"
        " */\n\n"
        'import type { TrFileData } from "./turnover-report";\n\n'
        f"export const TURNOVER_FILE_DATA: TrFileData = {body};\n"
    )
print("ok", len(body))
