# -*- coding: utf-8 -*-
"""
郑飞通 · 个人飞手精简版 路演 PPT 生成脚本（7 页极简版）
运行：python scripts/make_ppt.py
输出：slides/郑飞通-路演.pptx
"""
import ppt_lib
from ppt_lib import *
from ppt_lib import Presentation, Inches, Pt, PP_ALIGN, MSO_ANCHOR, MSO_SHAPE

ppt_lib.TOTAL = 7


def make_deck():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # =========================================================
    # 1 · 封面（满版主视觉）
    # =========================================================
    s = new_slide(prs, "081A2D")
    s.shapes.add_picture(str(ASSETS / "cover.png"), 0, 0, width=prs.slide_width, height=prs.slide_height)
    notes(s, "开场：各位评委好，我们是郑飞通——个人娱乐飞行报备助手。真实 UOM 记录显示，三次个人娱乐申请全部被退回，却只得到一句“空域冲突”。我们在提交之前完成冲突预检、AI 改方案、材料预审与飞后记录，把 10 小时全天申请改成 1 小时低风险窗口。")

    # =========================================================
    # 2 · 问题与答案
    # =========================================================
    s = new_slide(prs)
    header(s, "01 · 问题与答案", "白区报备，为什么还是被退回？", "用户提供的真实 UOM 记录（已脱敏）· 个人娱乐 · 3 次申请全部“不予批准”", title_size=27)
    # 左：真实记录大卡
    add_rect(s, 0.62, 1.62, 6.18, 4.98, fill=WHITE, line=LINE, radius=0.08)
    add_text(s, "3 / 3", 0.9, 1.8, 1.85, 0.9, size=52, color=RED, bold=True)
    add_text(s, "三次申请，三次退回", 2.72, 1.9, 3.8, 0.36, size=18, color=NAVY, bold=True)
    add_text(s, "个人娱乐 · 白区（适飞空域）仍被退回", 2.72, 2.33, 3.85, 0.28, size=11.2, color=MUTED)
    recs = [
        ("9404", "10 小时", "“个人飞行请在适飞空域……”", RED),
        ("0417", "13.5 小时", "“空域冲突”", RED),
        ("3117", "未完整显示", "审批意见未完整显示", MUTED),
    ]
    yy = 2.92
    for tail, dur, op, col in recs:
        add_rect(s, 0.88, yy, 5.66, 0.72, fill="F8FBFD", line="E4EDF4", radius=0.16)
        add_text(s, f"尾号 {tail}", 1.04, yy + 0.19, 1.12, 0.3, size=11.8, color=NAVY, bold=True)
        add_text(s, dur, 2.24, yy + 0.19, 1.1, 0.3, size=11.8, color=col, bold=True)
        add_text(s, op, 3.5, yy + 0.18, 2.9, 0.34, size=10.4, color="3E596F" if col != MUTED else MUTED, bold=col == RED)
        yy += 0.84
    add_rect(s, 0.88, 5.56, 5.66, 0.72, fill=NAVY, line="1F4A64", radius=0.14)
    add_text(s, "长时段 = 把更多管制、人群、大风，叠进同一个窗口", 1.06, 5.56, 5.3, 0.72, size=11.8, color="#E4F5FC", bold=True, valign=MSO_ANCHOR.MIDDLE)
    add_text(s, "真实截图还显示：三条记录的起飞/降落状态均为空。", 0.9, 6.34, 5.5, 0.22, size=9.3, color=MUTED)
    # 右：一句话定位 + 三个动词
    pill(s, "郑飞通 = UOM 前台的个人预检与改写助手", 7.1, 1.68, 5.55, 0.4, TEAL_S, TEAL_D, size=11.2)
    add_text(s, "不是替代官方审批，", 7.1, 2.25, 5.55, 0.52, size=27, color=NAVY, bold=True)
    add_text(s, "而是提交前先改到位。", 7.1, 2.83, 5.6, 0.54, size=27, color=TEAL_D, bold=True)
    steps = [
        ("01", "预检", "五维空域冲突 + RID 规则，逐条说清为什么"),
        ("02", "改写", "真实搜索候选：10 小时 → 1 小时，29 → 98 分"),
        ("03", "闭环", "材料 → 实时遥测 → 个人飞行记录"),
    ]
    yy = 3.72
    for num, title, desc in steps:
        add_circle(s, 7.12, yy + 0.05, 0.46, fill=TEAL_S)
        add_text(s, num, 7.12, yy + 0.05, 0.46, 0.46, size=11, color=TEAL_D, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s, title, 7.76, yy, 1.15, 0.34, size=15, color=NAVY, bold=True)
        add_text(s, desc, 8.9, yy + 0.04, 3.8, 0.4, size=11, color="4A667C")
        yy += 0.82
    add_text(s, "只保留个人飞手 · 三个页签 · 高德底图精准沙盘 · 无独立 RID 页面", 7.12, 6.25, 5.5, 0.25, size=9.8, color=MUTED)
    footer(s, 2)
    notes(s, "痛点讲稿：这是用户提供的真实 UOM 记录——三次个人娱乐申请全部被退回，意见只有“空域冲突”或“个人飞行请在适飞空域……”，其中两条还写了 10 小时和 13.5 小时。退回原因不可操作，飞手不知道改成几点能飞。郑飞通不是替代 UOM，而是把“预检、改写、闭环”三步做在提交之前，并且只保留个人飞手最需要的能力。")

    # =========================================================
    # 3 · 核心演示 29 → 98
    # =========================================================
    s = new_slide(prs)
    header(s, "02 · 核心演示", "从 29 分到 98 分，只要一次点击", "默认示例：如意湖全天申请 · 2026-12-20 · Mini 4 Pro · 演示数据")
    add_rich(s, [
        {"runs": [("29", {"size": 48, "color": RED, "bold": True}), ("  →  ", {"size": 34, "color": "8BA0B2", "bold": True}), ("98", {"size": 48, "color": GREEN, "bold": True})]}
    ], 0.64, 1.68, 3.9, 0.9)
    add_text(s, "预审评分 · 高风险 → 低风险可提交预审", 0.66, 2.55, 3.85, 0.26, size=10.6, color=MUTED)
    stats = [
        ("10h → 1h", "时段压缩", "11:15–12:15，避开临时管制与人群", TEAL_D, TEAL_S),
        ("150 → 100 m", "合规降高", "低于演示限高 120 m，匹配机型", SKY, BLUE_S),
        ("4+3 → 0", "冲突清零", "4 项阻断 + 3 项预警全部消解", GREEN, GREEN_S),
    ]
    yy = 3.04
    for val, lab, desc, col, soft in stats:
        add_rect(s, 0.62, yy, 3.92, 0.82, fill=WHITE, line=LINE, radius=0.14)
        pill(s, val, 0.76, yy + 0.12, 1.28 if "m" in val else 1.12, 0.34, soft, col, size=10.3)
        add_text(s, lab, 2.02 if "m" in val else 1.96, yy + 0.1, 2.0, 0.28, size=11.2, color=NAVY, bold=True)
        add_text(s, desc, 1.4 if "m" not in val else 1.45, yy + 0.43, 2.98, 0.3, size=9.2, color=MUTED)
        yy += 0.92
    pill(s, "材料预审 4/10 → 10/10 全通过", 0.64, 5.94, 3.85, 0.42, TEAL_S, TEAL_D, size=10.8)
    add_pic(s, "shots/04-personal-adopted.png", 4.92, 1.62, 7.72, ratio=1.6)
    add_text(s, "实拍：一键采纳后，左侧计划、评分与地图同步更新；材料、提交与飞后记录继续可走完。", 4.94, 6.68, 7.7, 0.23, size=9.1, color=MUTED)
    footer(s, 3)
    notes(s, "核心演示讲稿：先点“开始冲突预检”，默认全天申请拿到 29 分，7 项问题、4 个阻断。点“采纳 AI 优化方案”后，AI 把 10 小时压成 11:15–12:15 的 1 小时，高度从 150 米降到 100 米，开启 RID 并消解全部冲突，评分直接到 98，材料预审也从 4/10 变成 10/10。这不是写死答案，而是真实候选搜索的结果。")

    # =========================================================
    # 4 · 高德底图 + 精准沙盘
    # =========================================================
    s = new_slide(prs)
    header(s, "03 · 精准空域沙盘", "高德底图，放大到 600% 精确选点", "在线高德标准底图 · 实时天气同步（Open-Meteo）· 离线自动回退 · 非测绘成果")
    feats = [
        ("80%–600%", "按钮 / 滚轮缩放\n可拖拽平移", TEAL, TEAL_S),
        ("0.00001°", "光标实时经纬度\n十字准星", SKY, BLUE_S),
        ("6 位小数", "放大后点击\n精确选点", VIOLET, VIOLET_S),
        ("离线回退", "无网络自动切回\n自绘示意底图", GREEN, GREEN_S),
    ]
    yy = 1.68
    for val, desc, col, soft in feats:
        add_rect(s, 0.62, yy, 4.04, 0.94, fill=WHITE, line=LINE, radius=0.15)
        add_text(s, val, 0.82, yy + 0.19, 1.65, 0.52, size=22 if len(val) < 8 else 20, color=col, bold=True)
        add_text(s, desc, 2.48, yy + 0.15, 2.0, 0.64, size=10.8, color="405C72", bold=True, line_spacing=1.28, valign=MSO_ANCHOR.MIDDLE)
        yy += 1.08
    add_text(s, "定位当前计划点 260% · 一键适应全图 100% · 1/2 km 距离参考圈", 0.66, 6.15, 4.0, 0.25, size=9.6, color=MUTED)
    add_pic(s, "shots/14-personal-map-precise.png", 4.86, 1.62, 7.78, ratio=1.6)
    add_text(s, "截图：高德底图放大 260% 并精确选点；叠加层与所有业务数据为演示模拟。", 4.88, 6.66, 7.7, 0.23, size=9.1, color=MUTED)
    footer(s, 4)
    notes(s, "地图讲稿：在线时底图直接用高德标准地图，真实街道、水系、地标都在；断网或瓦片失败自动回退离线示意底图。当前小时天气通过 Open-Meteo 实时同步（郑州 13:45 晴 5℃、3 级风、能见度 14.2 km），其余时段保留演示预报，离线自动回退模拟气象。可以 80% 到 600% 缩放、拖拽平移、实时看光标经纬度、定位到计划点 260%，放大之后点击选点保存 6 位小数坐标。空域叠加层与业务数据均为演示模拟，非测绘成果。")

    # =========================================================
    # 5 · 三个页签闭环
    # =========================================================
    s = new_slide(prs)
    header(s, "04 · 个人闭环", "三个页签，从预检走到飞后", "诊断 → 材料预审 → 进度 · 记录（独立 RID 页签已删除，RID 仍为预检规则）", title_size=26)
    rows = [
        ("01", "诊断", "把退回原因前置", "29 → 98 一键采纳，冲突与预警清零"),
        ("02", "材料预审", "10/10 全通过", "辅助报备单可复制 / 下载 TXT（非官方）"),
        ("03", "进度 · 记录", "从提交走到飞后", "演示提交/审核 → 进度页实时遥测 → 自动归档"),
    ]
    yy = 1.72
    for num, title, big, desc in rows:
        add_rect(s, 0.62, yy, 5.3, 1.07, fill=WHITE, line=LINE, radius=0.15)
        add_circle(s, 0.84, yy + 0.28, 0.48, fill=TEAL_S)
        add_text(s, num, 0.84, yy + 0.28, 0.48, 0.48, size=11, color=TEAL_D, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s, title, 1.5, yy + 0.14, 1.4, 0.3, size=12.8, color=NAVY, bold=True)
        add_text(s, big, 2.85, yy + 0.14, 2.8, 0.3, size=12.2, color=TEAL_D, bold=True)
        add_text(s, desc, 1.5, yy + 0.55, 4.1, 0.34, size=10.3, color="4A667C")
        yy += 1.2
    add_rect(s, 0.62, 5.44, 5.3, 0.74, fill=NAVY, line="1F4A64", radius=0.14)
    add_text(s, "材料 → 提交 → 实时遥测 → 飞后记录，一条线走完", 0.84, 5.44, 4.9, 0.74, size=11.6, color="#E2F4FC", bold=True, valign=MSO_ANCHOR.MIDDLE)
    add_pic(s, "shots/09-personal-flight.png", 6.12, 1.62, 6.52, ratio=1.6)
    add_text(s, "实拍：确认起飞后，进度页内实时遥测；落地自动归档个人飞行记录。", 6.14, 5.91, 6.5, 0.23, size=9.1, color=MUTED)
    add_text(s, "小程序？不，是纯静态单文件网页：电脑双击即可演示，手机浏览器也可直接打开。", 6.14, 6.3, 6.45, 0.4, size=9.2, color="5A7489", line_spacing=1.1)
    footer(s, 5)
    notes(s, "闭环讲稿：个人版只保留三个页签：诊断、材料预审、进度整理记录。诊断完成 29 到 98 的改写，材料预审 10/10 并生成可复制/下载的辅助报备单，进度页可以模拟提交、受理、审核通过，确认起飞后在当前页内显示 8 帧实时遥测并自动归档个人飞行记录。独立的 RID 页签已经按要求删除，RID 仍作为预检规则保留。")

    # =========================================================
    # 6 · AI 与完成度
    # =========================================================
    s = new_slide(prs)
    header(s, "05 · AI 与完成度", "AI 真干活：本地决定事实，在线增强表达", "不是套壳 · 断网也能完整演示 · 在线 6.5 s 超时自动回退", title_size=26)
    # 左：极简流程
    add_rect(s, 0.62, 1.68, 5.9, 1.16, fill=NAVY, line="1F4A64", radius=0.14)
    add_text(s, "本地引擎（默认）", 0.86, 1.82, 3.0, 0.32, size=13, color="#7FE9DE", bold=True)
    add_text(s, "语义解析 · 冲突判定 · 候选搜索 · 材料生成", 0.86, 2.24, 5.4, 0.32, size=11.2, color="#DDEFFA")
    add_rect(s, 3.26, 2.94, 0.42, 0.34, fill=TEAL, shape=MSO_SHAPE.DOWN_ARROW)
    add_rect(s, 0.62, 3.38, 5.9, 0.94, fill=TEAL_S, line="C4E9E4", radius=0.14)
    add_text(s, "本地结果立即可用", 0.86, 3.5, 2.8, 0.3, size=12.8, color=TEAL_D, bold=True)
    add_text(s, "29→98 方案 · 逐条原因 · 10 项预审 · 辅助材料", 0.86, 3.88, 5.35, 0.3, size=10.8, color="285465")
    add_rect(s, 0.62, 4.48, 5.9, 0.94, fill=WHITE, line=LINE, radius=0.14)
    add_text(s, "可选在线大模型 · 只润色 ≤190 字", 0.86, 4.6, 4.8, 0.3, size=12.2, color=NAVY, bold=True)
    add_text(s, "不改事实 · 不承诺通过 · 不编造官方接口或法条", 0.86, 4.98, 5.35, 0.3, size=10.6, color="4A667C")
    pill(s, "在线失败自动回退本地，流程不中断", 0.62, 5.62, 5.9, 0.42, BLUE_S, "146E99", size=10.8)
    # 右：2×2 数据卡
    tiles = [
        ("13 / 13", "引擎单元测试通过", TEAL, TEAL_S),
        ("0 error", "全链路 E2E 0 控制台错误", GREEN, GREEN_S),
        ("712 KB", "单文件 · 内嵌字体 · 离线可跑", SKY, BLUE_S),
        ("高德 + 天气", "实时底图/天气 · 离线自动回退", VIOLET, VIOLET_S),
    ]
    for i, (val, lab, col, soft) in enumerate(tiles):
        x = 6.9 + (i % 2) * 2.92
        y = 1.68 + (i // 2) * 1.46
        add_rect(s, x, y, 2.78, 1.24, fill=WHITE, line=LINE, radius=0.16)
        add_text(s, val, x + 0.2, y + 0.17, 2.4, 0.46, size=25 if len(val) < 8 else 22, color=col, bold=True)
        add_text(s, lab, x + 0.2, y + 0.74, 2.42, 0.38, size=9.3, color=MUTED, line_spacing=1.05)
    add_text(s, "Premium UI v3 · HarmonyOS Sans 字体子集 · 14 张 E2E 截图", 6.92, 4.78, 5.7, 0.36, size=10.1, color="405C72", bold=True)
    add_text(s, "响应式 / 离线 / XSS / 在线回退 QA 全通过；所有业务数据为演示模拟，不替代官方审批。", 6.92, 5.28, 5.7, 0.6, size=9.4, color=MUTED, line_spacing=1.35)
    add_text(s, "30 秒讲清：规则与搜索决定事实，LLM 只润色；断网、在线失败都能完整演示。", 6.92, 6.12, 5.7, 0.5, size=9.8, color=TEAL_D, bold=True, line_spacing=1.25)
    footer(s, 6)
    notes(s, "AI 与完成度讲稿：原则是“先规则、后表达”。语义解析、冲突判定、候选搜索、材料生成全部本地完成，在线大模型可选，只润色不超过 190 字，6.5 秒超时自动回退，不改变事实、不承诺通过。质量上 13/13 单测、E2E 0 错误、712 KB 单文件内嵌字体，在线加载高德底图与 Open-Meteo 实时天气、离线自动回退；地点搜索基于内置索引；响应式、离线、XSS、在线回退 QA 都通过。")

    # =========================================================
    # 7 · 结尾
    # =========================================================
    s = new_slide(prs, "081A2D")
    for d, line in [(4.8, "133F57"), (3.4, "14536B"), (2.2, "135B72")]:
        c = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(9.2 + (4.8 - d) / 2), Inches(1.45 + (4.8 - d) / 2), Inches(d), Inches(d))
        c.fill.background(); c.line.color.rgb = rgb(line); c.line.width = Pt(1.2)
    add_text(s, "郑飞通", 0.86, 0.82, 4.6, 0.5, size=24, color=WHITE, bold=True)
    add_text(s, "ZHENGFEI TONG · 个人娱乐飞行报备助手", 0.88, 1.34, 6.0, 0.28, size=10.5, color="6B93AB")
    add_text(s, "让每一次起飞，", 0.86, 2.22, 8.0, 0.85, size=46, color="F3FBFF", bold=True)
    add_text(s, "有备而来。", 0.86, 3.08, 8.0, 0.95, size=58, color="66E6DA", bold=True)
    add_text(s, "个人娱乐飞行报备助手 · UOM 报备前置预审 · 空域冲突预检 · 高德底图精准沙盘", 0.9, 4.26, 11.0, 0.32, size=13.5, color="AFCBDB")
    nums = [("29 → 98", "预审评分"), ("10h → 1h", "长时段压缩"), ("80%–600%", "精准沙盘缩放")]
    xx = 0.88
    for val, lab in nums:
        add_text(s, val, xx, 5.12, 3.9, 0.54, size=27, color="79EADF", bold=True)
        add_text(s, lab, xx, 5.7, 3.9, 0.28, size=10.5, color="8FB3C8")
        xx += 4.0
    add_text(s, "谢谢各位评委！欢迎提问与现场体验。", 0.9, 6.36, 8.0, 0.36, size=15.5, color="F0FAFF", bold=True)
    add_text(s, "郑州航空工业管理学院 × 中源黑客松 2026 · 赛道 04 低空经济与智慧空港", 0.9, 6.82, 10.0, 0.24, size=9.8, color="7398B0")
    add_text(s, "演示数据 · 不替代 UOM 官方审批 · 模拟遥测 · 混合 AI 离线兜底", 0.9, 7.08, 10.0, 0.24, size=9.1, color="5E839C")
    notes(s, "收束：郑飞通个人版只做一件事——在提交之前，帮个人娱乐飞手把冲突查清楚、把方案改到位、把飞后记录留下来。高德底图看得清、600% 放大选得准、AI 把 10 小时压成 1 小时。不是替代官方审批，也不做企业调度。郑飞通，让每一次起飞，有备而来。谢谢各位评委！")

    out = SLIDES / "郑飞通-路演.pptx"
    prs.save(str(out))
    print(f"saved: {out} ({out.stat().st_size/1024:.1f} KB), slides={len(prs.slides)}")


if __name__ == "__main__":
    make_deck()
