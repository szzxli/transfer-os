"""构建 mobile/www 的静态数据包。

输入：
  rules/2026-27/tag/uc-*.yaml   6 所 UC 的 TAG 规则
  data/raw/assist_*.json         25 份 articulation 报告
输出：
  mobile/www/js/tag-data.js      TAG_DATA = {school_id: rule}
  mobile/www/js/artic-data.js    ARTIC_DATA = [report, ...]（紧凑格式）
"""
import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
TAG_DIR = ROOT / "rules" / "2026-27" / "tag"
RAW_DIR = ROOT / "data" / "raw"
OUT_JS = ROOT / "mobile" / "www" / "js"


def norm_school(school: str) -> str:
    s = school.strip().lower().replace(" ", "-").replace("_", "-")
    if not s.startswith("uc-"):
        s = "uc-" + s
    return s


def build_tag_data() -> dict:
    data = {}
    for path in sorted(TAG_DIR.glob("uc-*.yaml")):
        sid = path.stem
        with open(path, encoding="utf-8") as f:
            rule = yaml.safe_load(f)
        rule["_school_id"] = sid
        data[sid] = rule
    return data


def load_shipped_artic() -> list:
    """已发布的紧凑报告（artic-gz-*.js）。增量抓取时用来保留尚未重抓的学校。"""
    import base64
    import gzip

    shards = sorted(
        OUT_JS.glob("artic-gz-*.js"),
        key=lambda p: int(re.search(r"(\d+)", p.stem).group(1)),
    )
    if not shards:
        return []
    b64 = ""
    for path in shards:
        m = re.search(r'ARTIC_GZ\s*\+?=\s*"([^"]*)"', path.read_text(encoding="utf-8"))
        if not m:
            raise ValueError(f"{path.name} 没有 ARTIC_GZ 字符串")
        b64 += m.group(1)
    data = json.loads(gzip.decompress(base64.b64decode(b64)))
    if not isinstance(data, list):
        raise ValueError("已发布 articulation 不是列表")
    return data


def _report_key(report: dict) -> tuple:
    return (report.get("cc") or "", report.get("target") or "", report.get("major") or "")


def _prefer_report(current: dict, incoming: dict) -> dict:
    """同一 (学院, 目标校, 专业) 保留较新学年；学年相同则保留映射更多的那份。"""
    if (incoming.get("year") or "") > (current.get("year") or ""):
        return incoming
    if (incoming.get("year") or "") < (current.get("year") or ""):
        return current
    if len(incoming.get("mappings") or []) >= len(current.get("mappings") or []):
        return incoming
    return current


def merge_artic(shipped: list, fresh: list) -> list:
    merged = {}
    for report in shipped:
        merged[_report_key(report)] = report
    for report in fresh:
        key = _report_key(report)
        merged[key] = _prefer_report(merged[key], report) if key in merged else report
    return list(merged.values())


def build_artic_data() -> list:
    reports = []
    for path in sorted(RAW_DIR.glob("assist_*.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        r = payload.get("report") or {}
        if not r.get("mappings"):
            continue
        # 紧凑映射：只保留对比器/校验器需要的字段（cu=cc_units，供浪费计数器用）
        mappings = []
        for m in r["mappings"]:
            mappings.append({
                "cc": m.get("cc_code") or "",
                "cc_t": m.get("cc_title") or "",
                "cu": m.get("cc_units") or "",
                "tc": m.get("target_code") or "",
                "tt": m.get("target_title") or "",
                "st": m.get("status") or "",
                "sec": m.get("section") or "",
            })
        reports.append({
            "cc": r.get("cc_name", ""),
            "target": r.get("target_name", ""),
            "major": r.get("major", ""),
            "year": r.get("academic_year", ""),
            "published": r.get("published_date", ""),
            "mappings": mappings,
        })
    # 每份 (CC, 目标校, 专业) 只保留最新学年：同专业新旧混装会让
    # 对比器先命中旧版（first-match），新数据反而用不上。新学年
    # 尚未发布的专业保留旧版，卡片上标年份并给出旧版提醒。
    latest = {}
    for r in reports:
        key = (r["cc"], r["target"], r["major"])
        if r["year"] > latest.get(key, ""):
            latest[key] = r["year"]
    reports = [r for r in reports
               if r["year"] == latest[(r["cc"], r["target"], r["major"])]]
    return reports


def write_js_module(path: Path, var_name: str, data) -> int:
    def _default(o):
        if hasattr(o, "isoformat"):
            return o.isoformat()
        return str(o)
    js = f"// 自动生成：mobile/scripts/build-data.py，请勿手改。\n"
    js += f"var {var_name} = {json.dumps(data, ensure_ascii=False, separators=(',', ':'), default=_default)};\n"
    path.write_text(js, encoding="utf-8")
    return len(js)


def write_artic_gz(out_dir: Path, artic: list, chunk_kb: int = 100) -> tuple:
    """articulation 数据打包：紧凑 JSON -> gzip -> base64，切 N 块（每块 <= chunk_kb KB，
    避开推送工具单参数 128KB 限制）。
    输出 artic-gz-{1..N}.js（var ARTIC_GZ=... / ARTIC_GZ+=...）+ artic-boot.js（解压引导）。
    HTML 里按顺序引用；app 初始化需等 window.ARTIC_READY。
    旧的 artic-data*.js / artic-gz-*.js 如存在则删除。"""
    import gzip as _gzip, base64 as _b64

    def _default(o):
        if hasattr(o, "isoformat"):
            return o.isoformat()
        return str(o)

    for old in sorted(out_dir.glob("artic-data*.js")) + sorted(out_dir.glob("artic-gz-*.js")):
        old.unlink()
    raw = json.dumps(artic, ensure_ascii=False, separators=(",", ":"), default=_default).encode("utf-8")
    b64 = _b64.b64encode(_gzip.compress(raw, mtime=0)).decode()
    chunk = chunk_kb * 1024
    parts = [b64[i:i + chunk] for i in range(0, len(b64), chunk)]
    names = []
    for i, part in enumerate(parts, 1):
        body = ("var ARTIC_GZ=\"%s\";\n" if i == 1 else "ARTIC_GZ+=\"%s\";\n") % part
        (out_dir / f"artic-gz-{i}.js").write_text(
            "// 自动生成：mobile/scripts/build-data.py，请勿手改。\n" + body,
            encoding="utf-8")
        names.append(f"artic-gz-{i}.js")
    from datetime import date as _date
    (out_dir / "artic-boot.js").write_text(
        "/* Articulation 数据引导：解压 ARTIC_GZ(gzip+base64) -> ARTIC_DATA。\n"
        "   自动生成流程见 mobile/scripts/build-data.py。*/\n"
        "var ARTIC_DATA = [];\n"
        f"var ARTIC_META = {{ fetched: \"{_date.today().isoformat()}\" }};\n"
        "var ARTIC_READY = (function () {\n"
        "  function fail(e) { try { console.error(\"[artic] data load failed\", e); } catch (_) {} }\n"
        "  try {\n"
        "    if (typeof DecompressionStream === \"undefined\") throw new Error(\"no DecompressionStream\");\n"
        "    var bin = Uint8Array.from(atob(ARTIC_GZ), function (c) { return c.charCodeAt(0); });\n"
        "    var stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream(\"gzip\"));\n"
        "    return new Response(stream).text().then(function (t) {\n"
        "      ARTIC_DATA = JSON.parse(t);\n"
        "    }).catch(fail);\n"
        "  } catch (e) { fail(e); return Promise.resolve(); }\n"
        "})();\n",
        encoding="utf-8")
    return names + ["artic-boot.js"], len(raw), len(b64)


def rewrite_shard_refs(names: list[str]) -> dict:
    """按实际生成的分片数重写 HTML/SW 的分片引用（防漏改）。

    names 为 write_artic_gz 返回的文件名；只取 artic-gz-{1..N}.js。
    compare.html / validate.html：重写连续的
      <script src="js/artic-gz-N.js?v=V"></script> 行，保留原 ?v=；
    sw.js：重写连续的 './js/artic-gz-N.js', 行。
    重写后逐文件校验引用数 == 实际分片数；任一处不符就抛错，
    绝不静默落盘半改的文件。返回 {相对路径: 行数}。
    """
    import re as _re

    www = ROOT / "mobile" / "www"
    gz = [n for n in names if n.startswith("artic-gz-")]
    if not gz:
        raise ValueError("write_artic_gz 未返回任何 artic-gz 分片")
    report = {}
    for rel in ("compare.html", "validate.html", "semester.html"):
        p = www / rel
        text = p.read_text(encoding="utf-8")
        m = _re.search(r'<script src="js/artic-gz-1\.js\?v=([^"]*)"></script>', text)
        if not m:
            raise ValueError(f"{rel} 里找不到 artic-gz-1.js 的 script 引用")
        v = m.group(1)
        block = "".join(f'<script src="js/{n}?v={v}"></script>\n' for n in gz)
        new, cnt = _re.subn(
            r'(?:<script src="js/artic-gz-\d+\.js\?v=[^"]*"></script>\n)+',
            block, text, count=1)
        if not cnt:
            raise ValueError(f"{rel} 里找不到连续的 artic-gz script 块")
        if len(_re.findall(r"artic-gz-\d+\.js", new)) != len(gz):
            raise ValueError(f"{rel} 重写后引用数 != 分片数 {len(gz)}")
        p.write_text(new, encoding="utf-8")
        report[rel] = len(gz)
    p = www / "sw.js"
    text = p.read_text(encoding="utf-8")
    block = "".join(f"  './js/{n}',\n" for n in gz)
    new, cnt = _re.subn(r"(?:  '\./js/artic-gz-\d+\.js',\n)+", block, text, count=1)
    if not cnt:
        raise ValueError("sw.js 里找不到连续的 artic-gz ASSETS 行")
    if len(_re.findall(r"artic-gz-\d+\.js", new)) != len(gz):
        raise ValueError(f"sw.js 重写后引用数 != 分片数 {len(gz)}")
    p.write_text(new, encoding="utf-8")
    report["sw.js"] = len(gz)
    return report


def build_ge_data() -> dict:
    """20 所 CC 的 Cal-GETC 课程清单：{cc: {course_code: [areas]}}。"""
    data = {}
    for path in sorted(RAW_DIR.glob("calgetc_*.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        r = payload.get("report") or {}
        cc = r.get("cc", "")
        if not cc or not r.get("courses"):
            continue
        idx = {}
        for c in r["courses"]:
            code = (c.get("code") or "").strip().upper()
            areas = [a for a in (c.get("areas") or []) if a]
            if code and areas:
                idx[code] = areas
        if idx:
            data[cc] = idx
    return data


def build_tagchance_data(tag: dict) -> dict:
    """TAG 一致性检查用精简数据：每校 {id, name, gpa:[min,max], excluded:[...]}。
    gpa 为该校各学院/专业 TAG 最低 GPA 要求区间；excluded 为专业排除名单原文。
    future_excluded_2028 为下一申请季（Fall 2028）新增排除名单原文，仅作未来提示
    展示用，绝不参与判定逻辑（判定只读 excluded，即当前季 Fall 2027 名单）。
    注：本函数在 2026-11-12 #100 分片重构中被误删（main 不再生成 tagchance-data.js），
    2026-11-13 #108 恢复并扩展。"""
    campuses = []
    for cid, c in (tag or {}).items():
        req = (c or {}).get("requirements", {}) or {}
        nums = []

        def walk(o):
            if isinstance(o, dict):
                for v in o.values():
                    walk(v)
            elif isinstance(o, list):
                for v in o:
                    walk(v)
            elif isinstance(o, (int, float)) and not isinstance(o, bool):
                if 1.0 <= o <= 4.5:
                    nums.append(float(o))

        for k in ("min_gpa", "min_gpa_by_major"):
            if k in req:
                walk(req[k])
        excl = []
        for k, v in req.items():
            # 只取当前申请季（Fall 2027）的排除名单；fall_2028_additions 是下一季的，不混入
            if k.startswith("excluded") and "2028" not in k and isinstance(v, list):
                for e in v:
                    if isinstance(e, str) and e.strip():
                        excl.append(e.strip())
        fut = []
        v28 = req.get("excluded_majors_fall_2028_additions")
        if isinstance(v28, list):
            for e in v28:
                if isinstance(e, str) and e.strip():
                    fut.append(e.strip())
        campuses.append({
            "id": cid,
            "name": (c or {}).get("school", cid),
            "gpa": [min(nums), max(nums)] if nums else [0, 0],
            "excluded": excl,
            "future_excluded_2028": fut,
        })
    campuses.sort(key=lambda c: c["name"])
    return {"campuses": campuses}


def build_admit_data() -> dict:
    """UCLA Transfer Profile by Major（Fall 2025 + impacted 标记）。"""
    path = RAW_DIR / "ucla_admit_2025.json"
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}
    r = payload.get("report") or {}
    majors = []
    for m in r.get("majors") or []:
        majors.append({
            "n": m.get("name", ""),
            "k": m.get("key", ""),
            "a": m.get("applicants"),
            "r": m.get("admit_rate"),
            "g1": m.get("gpa25"),
            "g2": m.get("gpa75"),
            "imp": bool(m.get("impacted")),
        })
    return {
        "campus": r.get("campus", "UCLA"),
        "cycle": r.get("cycle", ""),
        "source": r.get("source", ""),
        "majors": majors,
    }


def write_gz_bundle(out_dir: Path, base: str, var_name: str,
                    ready_name: str, data_name: str, data) -> tuple:
    """通用 gzip+base64 打包：小数据单文件，大数据切 2 块。
    输出 {base}-gz-1.js（var VAR=...）[+ {base}-gz-2.js（VAR+=...）]
    + {base}-boot.js（解压 -> DATA，Promise READY）。"""
    import gzip as _gzip, base64 as _b64

    def _default(o):
        if hasattr(o, "isoformat"):
            return o.isoformat()
        return str(o)

    for old in sorted(out_dir.glob(f"{base}-gz-*.js")) + \
            sorted(out_dir.glob(f"{base}-data*.js")):
        old.unlink()
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"),
                     default=_default).encode("utf-8")
    b64 = _b64.b64encode(_gzip.compress(raw, mtime=0)).decode()
    names = []
    if len(b64) < 400000:
        (out_dir / f"{base}-gz-1.js").write_text(
            "// 自动生成：mobile/scripts/build-data.py，请勿手改。\n"
            "var %s=\"%s\";\n" % (var_name, b64), encoding="utf-8")
        names.append(f"{base}-gz-1.js")
    else:
        half = (len(b64) + 1) // 2
        (out_dir / f"{base}-gz-1.js").write_text(
            "// 自动生成：mobile/scripts/build-data.py，请勿手改。\n"
            "var %s=\"%s\";\n" % (var_name, b64[:half]), encoding="utf-8")
        (out_dir / f"{base}-gz-2.js").write_text(
            "%s+=\"%s\";\n" % (var_name, b64[half:]), encoding="utf-8")
        names += [f"{base}-gz-1.js", f"{base}-gz-2.js"]
    (out_dir / f"{base}-boot.js").write_text(
        "/* 自动生成：mobile/scripts/build-data.py，请勿手改。\n"
        "   解压 %s(gzip+base64) -> %s。*/\n"
        "var %s = {};\n"
        "var %s = (function () {\n"
        "  function fail(e) { try { console.error(\"[%s] data load failed\", e); } catch (_) {} }\n"
        "  try {\n"
        "    if (typeof DecompressionStream === \"undefined\") throw new Error(\"no DecompressionStream\");\n"
        "    var bin = Uint8Array.from(atob(%s), function (c) { return c.charCodeAt(0); });\n"
        "    var stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream(\"gzip\"));\n"
        "    return new Response(stream).text().then(function (t) {\n"
        "      %s = JSON.parse(t);\n"
        "    }).catch(fail);\n"
        "  } catch (e) { fail(e); return Promise.resolve(); }\n"
        "})();\n" % (var_name, data_name, data_name, ready_name, base,
                     var_name, data_name),
        encoding="utf-8")
    names.append(f"{base}-boot.js")
    return names, len(raw), len(b64)


def main():
    OUT_JS.mkdir(parents=True, exist_ok=True)
    tag = build_tag_data()
    shipped = load_shipped_artic()
    fresh = build_artic_data()
    artic = merge_artic(shipped, fresh)
    print(f"articulation 合并: 已发布 {len(shipped)} + 新抓取 {len(fresh)} -> {len(artic)}")
    n1 = write_js_module(OUT_JS / "tag-data.js", "TAG_DATA", tag)
    tc = build_tagchance_data(tag)
    ntc = write_js_module(OUT_JS / "tagchance-data.js", "TAG_CHANCE", tc)
    print(f"TAG 一致性精简: {len(tc['campuses'])} 校 -> tagchance-data.js {ntc/1024:.1f} KB")
    names, raw_len, b64_len = write_artic_gz(OUT_JS, artic)
    print(f"TAG 学校: {len(tag)} -> tag-data.js {n1/1024:.1f} KB")
    print(f"报告: {len(artic)} 份, mappings: {sum(len(r['mappings']) for r in artic)} "
          f"-> raw {raw_len/1048576:.2f} MB, gz+b64 {b64_len/1024:.1f} KB: {', '.join(names)}")
    n_gz = len([n for n in names if n.startswith("artic-gz-")])
    refs = rewrite_shard_refs(names)
    print(f"分片引用已按 {n_gz} 块重写："
          + "、".join(f"{k} {v} 行" for k, v in refs.items()))
    print("HTML 引用: " + "".join(f'\n<script src="js/{s}"></script>' for s in names))
    ge = build_ge_data()
    if ge:
        gnames, graw, gb64 = write_gz_bundle(OUT_JS, "ge", "GE_GZ",
                                             "GE_READY", "GE_DATA", ge)
        n_cc = len(ge)
        n_pair = sum(len(v) for v in ge.values())
        print(f"GE: {n_cc} 所 CC, {n_pair} 门课 -> raw {graw/1024:.1f} KB, "
              f"gz+b64 {gb64/1024:.1f} KB: {', '.join(gnames)}")
    admit = build_admit_data()
    if admit.get("majors"):
        anames, araw, ab64 = write_gz_bundle(OUT_JS, "admit", "ADMIT_GZ",
                                             "ADMIT_READY", "ADMIT_DATA", admit)
        print(f"录取: {admit['campus']} {admit['cycle']}, "
              f"{len(admit['majors'])} 个专业 -> raw {araw/1024:.1f} KB, "
              f"gz+b64 {ab64/1024:.1f} KB: {', '.join(anames)}")


if __name__ == "__main__":
    main()
