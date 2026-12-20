# -*- coding: utf-8 -*-
"""
郑飞通 · 个人飞手精简版 路演 PPT 生成脚本（9 页）
运行：python scripts/make_ppt.py
输出：slides/郑飞通-路演.pptx
"""
from pathlib import Path
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn
from lxml import etree
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "shots"
ASSETS = ROOT / "assets"
SLIDES = ROOT / "slides"
SLIDES.mkdir(exist_ok=True)
FONT = "Microsoft YaHei"
NAVY, TEAL, TEAL_D, TEAL_S = "0B1F33", "0FA6A6", "0A8189", "E7F8F6"
SKY, BLUE_S, GREEN, GREEN_S = "1D9BD1", "E8F4FC", "149B68", "E6F7EF"
AMBER, AMBER_S, RED, RED_S = "E9920B", "FFF4DF", "DF4B4F", "FDECEC"
VIOLET, VIOLET_S, ORANGE_S = "6558E8", "EFEDFE", "FFF0E4"
BG, TEXT, MUTED, LINE, WHITE = "F3F7FA", "12263A", "6B7F92", "D8E4ED", "FFFFFF"
TOTAL = 9


def rgb(h):
    return RGBColor.from_string(h.replace("#", "").upper())


def style_run(run, size=14, color=TEXT, bold=False, italic=False):
    run.font.name = FONT
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = rgb(color)
    rPr = run._r.get_or_add_rPr()
    rPr.set("lang", "zh-CN")
    for tag in ("a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = etree.SubElement(rPr, qn(tag))
        el.set("typeface", FONT)


def add_text(slide, text, x, y, w, h, size=14, color=TEXT, bold=False, align=PP_ALIGN.LEFT,
             valign=MSO_ANCHOR.TOP, line_spacing=1.08, space_after=0):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.clear(); tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = valign
    lines = text.split("\n") if isinstance(text, str) else list(text)
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align; p.line_spacing = line_spacing; p.space_after = Pt(space_after); p.space_before = Pt(0)
        r = p.add_run(); r.text = line
        style_run(r, size=size, color=color, bold=bold)
    return tb


def add_rich(slide, paras, x, y, w, h, valign=MSO_ANCHOR.TOP, space_after=2, line_spacing=1.08):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.clear(); tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = valign
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = para.get("align", PP_ALIGN.LEFT); p.line_spacing = para.get("line_spacing", line_spacing)
        p.space_after = Pt(para.get("space_after", space_after)); p.space_before = Pt(0)
        for text, opts in para["runs"]:
            r = p.add_run(); r.text = text
            style_run(r, size=opts.get("size", 13), color=opts.get("color", TEXT), bold=opts.get("bold", False), italic=opts.get("italic", False))
    return tb


def add_rect(slide, x, y, w, h, fill=WHITE, line=None, line_w=0.75, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.09):
    sh = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        try: sh.adjustments[0] = radius
        except Exception: pass
    if fill is None: sh.fill.background()
    else: sh.fill.solid(); sh.fill.fore_color.rgb = rgb(fill)
    if line is None: sh.line.fill.background()
    else: sh.line.color.rgb = rgb(line); sh.line.width = Pt(line_w)
    try: sh.shadow.inherit = False
    except Exception: pass
    if sh.has_text_frame: sh.text_frame.text = ""
    return sh


def add_circle(slide, x, y, d, fill=TEAL_S, line=None, line_w=1.0):
    return add_rect(slide, x, y, d, d, fill=fill, line=line, line_w=line_w, shape=MSO_SHAPE.OVAL)


def pill(slide, text, x, y, w, h, fill, color, size=10.5, bold=True, line=None):
    add_rect(slide, x, y, w, h, fill=fill, line=line, radius=0.5)
    add_text(slide, text, x + 0.05, y, w - 0.1, h, size=size, color=color, bold=bold, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)


def arrow(slide, x, y, w=0.26, h=0.24, color=TEAL):
    sh = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(x), Inches(y), Inches(w), Inches(h))
    sh.fill.solid(); sh.fill.fore_color.rgb = rgb(color); sh.line.fill.background()
    try: sh.shadow.inherit = False
    except Exception: pass
    return sh


def add_pic(slide, rel_path, x, y, w, ratio=1.6, border=True):
    path = ROOT / rel_path
    h = w / ratio
    if border:
        add_rect(slide, x - 0.05, y - 0.05, w + 0.1, h + 0.1, fill=WHITE, line="C9D9E5", line_w=1.0, radius=0.035)
    pic = slide.shapes.add_picture(str(path), Inches(x), Inches(y), Inches(w), Inches(h))
    if border:
        pic.line.color.rgb = rgb("D4E0EA"); pic.line.width = Pt(0.75)
    return pic, h


def new_slide(prs, bg=BG):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    slide.background.fill.solid(); slide.background.fill.fore_color.rgb = rgb(bg)
    return slide


def header(slide, kicker, title, subtitle=None, title_size=25):
    add_text(slide, kicker, 0.62, 0.33, 12.1, 0.28, size=10.5, color=TEAL_D, bold=True)
    add_text(slide, title, 0.62, 0.59, 12.1, 0.55, size=title_size, color=NAVY, bold=True, line_spacing=1.0)
    if subtitle:
        add_text(slide, subtitle, 0.63, 1.17, 12.1, 0.3, size=11.5, color=MUTED)


def footer(slide, n):
    add_text(slide, "郑飞通 · 让每一次起飞，有备而来", 0.62, 7.12, 5.0, 0.22, size=9, color="7C93A5")
    add_text(slide, "个人飞手精简版 · 演示数据 · 非官方审批 · 模拟 RID 遥测", 7.2, 7.12, 4.9, 0.22, size=9, color="8CA0B0", align=PP_ALIGN.RIGHT)
    add_text(slide, f"{n:02d} / {TOTAL:02d}", 12.27, 7.12, 0.45, 0.22, size=9, color="8CA0B0", align=PP_ALIGN.RIGHT)


def notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text.strip()


def make_deck():
    prs = Presentation(); prs.slide_width = Inches(13.333); prs.slide_height = Inches(7.5)

    # 1 · 封面
    s = new_slide(prs, "081A2D")
    s.shapes.add_picture(str(ASSETS / "cover.png"), 0, 0, width=prs.slide_width, height=prs.slide_height)
    notes(s, "开场：各位评委好，我们是郑飞通——个人娱乐飞行报备助手。我们发现飞手在 UOM 白区报备时仍常被退回，却不知道冲突在哪、怎么改。郑飞通在提交前做空域冲突预检、AI 改方案、材料预审与 RID 自检，把 10 小时全天申请改成 1 小时低风险窗口。全程演示数据、非官方审批、模拟遥测。")

    # 2 · 真实痛点
    s = new_slide(prs)
    header(s, "01 · 真实痛点", "白区报备，为什么还是被退回？", "用户提供的 UOM 飞行活动申请记录（已脱敏）· 个人娱乐 · 3 次申请全部“不予批准”", title_size=26)
    add_rect(s, 0.62, 1.62, 6.95, 5.22, fill=WHITE, line=LINE)
    add_text(s, "3 / 3", 0.9, 1.82, 1.75, 0.8, size=42, color=RED, bold=True)
    add_text(s, "个人娱乐申请全部被退回", 2.62, 1.9, 4.7, 0.36, size=15.5, color=NAVY, bold=True)
    add_text(s, "真实 UOM 记录 · 审批意见截图由飞手提供，公开作品仅展示脱敏摘要", 2.62, 2.28, 4.75, 0.3, size=10.5, color=MUTED)
    pill(s, "真实记录驱动", 5.82, 1.86, 1.42, 0.32, RED_S, "B52F35", size=10)
    rows = [
        ("9404", "2026-11-06 提交", "计划 11-08 09:00–19:00", "10 小时", "审批意见：“个人飞行请在适飞空域……”"),
        ("0417", "2026-09-12 提交", "计划 09-13 08:00–21:29", "13.5 小时", "审批意见：“空域冲突”"),
        ("3117", "2026-09-08 提交", "预计飞行时段未完整显示", "—", "审批意见未完整显示"),
    ]
    y = 2.96
    for tail, submitted, window, dur, opinion in rows:
        add_rect(s, 0.88, y, 6.43, 1.03, fill="F8FBFD", line="E3EDF4", radius=0.12)
        add_text(s, f"尾号 {tail}", 1.02, y + 0.12, 1.1, 0.28, size=12.2, color=NAVY, bold=True)
        add_text(s, submitted, 1.02, y + 0.45, 1.18, 0.28, size=9.2, color=MUTED)
        add_text(s, window, 2.26, y + 0.12, 2.08, 0.3, size=11.4, color=TEXT, bold=True)
        add_text(s, f"个人娱乐 · 时段跨度 {dur}", 2.26, y + 0.46, 2.08, 0.28, size=9.4, color=MUTED)
        pill(s, "不予批准", 4.42, y + 0.12, 1.02, 0.3, RED_S, "B52F35", size=10)
        hot = ("空域" in opinion or "适飞" in opinion)
        add_text(s, opinion, 5.56, y + 0.1, 1.62, 0.8, size=9.3, color="8C3A3E" if hot else MUTED, bold=hot, line_spacing=1.08)
        y += 1.16
    add_text(s, "真实截图还显示：三条记录的“起飞状态 / 降落状态”均为空 —— 报备只是起点，飞后没有形成记录闭环。", 0.9, 6.47, 6.4, 0.3, size=9.8, color=MUTED, line_spacing=1.15)
    add_rect(s, 7.8, 1.62, 4.9, 1.28, fill=AMBER_S, line="F2D8A4")
    add_text(s, "10h / 13.5h", 8.02, 1.78, 4.45, 0.5, size=24, color="B36A00", bold=True)
    add_text(s, "把申请写成“全天”，就把更多临时管制、人群活动、午后大风与别人任务，全叠进同一窗口。", 8.02, 2.25, 4.45, 0.55, size=11.2, color="8C5A12", line_spacing=1.15)
    add_rect(s, 7.8, 3.05, 4.9, 1.16, fill=RED_S, line="F2CCCC")
    add_text(s, "“空域冲突”", 8.02, 3.18, 2.4, 0.42, size=21, color="B52F35", bold=True)
    add_text(s, "一句退回，没有告诉飞手：冲突在哪、与谁冲突、改成几点能飞，只能反复猜、反复报。", 8.02, 3.62, 4.45, 0.5, size=11.2, color="873A3E", line_spacing=1.15)
    add_rect(s, 7.8, 4.36, 4.9, 2.48, fill=NAVY)
    add_text(s, "核心洞察", 8.02, 4.52, 2.2, 0.3, size=12, color="6EEADF", bold=True)
    add_text(s, "白区 ≠ 随便飞：适飞空域仍可能撞上临时管制 / 他人任务 / 人群 / 气象。", 8.02, 4.88, 4.46, 0.34, size=11.2, color="E3F1FA")
    add_text(s, "退回原因不可操作：飞手真正需要的是“改成几点、多高、什么机型能飞”。", 8.02, 5.27, 4.46, 0.34, size=11.2, color="E3F1FA")
    add_text(s, "RID 成为新门槛：电子车牌不检测、广播没开启，同样阻断起飞。", 8.02, 5.66, 4.46, 0.34, size=11.2, color="E3F1FA")
    pill(s, "郑飞通：在提交前，把冲突查清楚、把方案改到位", 8.02, 6.25, 4.46, 0.4, "123B57", "8EF3E8", size=11.3)
    footer(s, 2)
    notes(s, "开场 30 秒：郑州飞无人机的人越来越多，但报备仍然难。我们拿到一位飞手的真实 UOM 记录：三次个人娱乐申请全部不予批准；审批意见写着‘空域冲突’‘个人飞行请在适飞空域……’；其中两条时段长达 10 小时和 13.5 小时。被退回后只知道不通过，却不知道哪里冲突、改成几点能飞。郑飞通不替代 UOM，而是在提交之前把冲突查清楚、把方案改到位。")

    # 3 · 定位与个人版流程
    s = new_slide(prs)
    header(s, "02 · 产品定位", "个人娱乐飞行报备：先预检、再提交，少被退回", "精简为个人飞手版：聚焦娱乐飞行，不替代 UOM，不做企业多机调度", title_size=26)
    steps = [
        ("01", "输入飞行计划", "一句话 / 表单\n地图选点 / 预设点位", TEAL_S, TEAL_D),
        ("02", "冲突预检 + RID", "五维空域规则\nRID 纳入预检", BLUE_S, "146E99"),
        ("03", "AI 改方案 + 材料", "一键改期 / 降高 / 开 RID\n10 项预审 + 辅助材料", VIOLET_S, "5143C4"),
        ("04", "演示审批 + 飞后", "进度跟踪 · RID 遥测\n个人飞行记录归档", AMBER_S, "A86200"),
    ]
    x = 0.62
    for i, (num, t, d, soft, col) in enumerate(steps):
        add_rect(s, x, 1.68, 2.72, 1.62, fill=WHITE, line=LINE, radius=0.12)
        add_circle(s, x + 0.2, 1.86, 0.42, fill=soft)
        add_text(s, num, x + 0.2, 1.86, 0.42, 0.42, size=12.5, color=col, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s, t, x + 0.72, 1.9, 1.9, 0.3, size=13.4, color=NAVY, bold=True)
        add_text(s, d, x + 0.22, 2.42, 2.35, 0.7, size=10.5, color="405C72", line_spacing=1.24)
        if i < 3: arrow(s, x + 2.78, 2.37, 0.22, 0.22)
        x += 3.0
    add_rect(s, 0.62, 3.62, 5.94, 3.08, fill=WHITE, line=LINE)
    add_text(s, "精简后保留的个人核心能力", 0.86, 3.8, 5.3, 0.32, size=13.4, color=NAVY, bold=True)
    feats = [
        ("一句话语义解析", "地点 · 时段 · 时长 · 机型 · 高度 · RID 自动变成结构化计划"),
        ("可缩放精准沙盘", "80%–600% 缩放 · 拖拽平移 · 0.00001° 光标读数 · 精确选点"),
        ("AI 可执行改方案", "真实候选搜索：29 → 98，10 小时 → 1 小时，150m → 100m"),
        ("材料预审与辅助报备单", "10 项清单逐条检查，可复制 / 下载 TXT（非官方申请表）"),
        ("预检联动与飞后记录", "RID 状态纳入预检；确认起飞后 8 帧实时遥测、落地自动归档个人记录"),
    ]
    for i, (lab, desc) in enumerate(feats):
        yy = 4.22 + i * 0.48
        add_circle(s, 0.86, yy + 0.05, 0.17, fill=TEAL_S)
        add_text(s, "✓", 0.86, yy + 0.035, 0.17, 0.17, size=8, color=TEAL_D, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_rich(s, [{"runs": [(lab + "：", {"size": 10.7, "color": "214B60", "bold": True}), (desc, {"size": 10.2, "color": "4F687B"})]}], 1.13, yy - 0.01, 5.2, 0.4, line_spacing=1.05)
    add_rect(s, 6.76, 3.62, 5.94, 3.08, fill=NAVY, line="1F4A64")
    add_text(s, "本次改版的关键词：更轻、更准、更聚焦", 7.0, 3.8, 5.4, 0.32, size=13.4, color="7FE9DE", bold=True)
    downs = [
        ("去掉了什么", "企业端、多机排期、应急演练、合规台账、独立 RID 检测页签"),
        ("留下了什么", "个人飞手从“想飞”到“飞后留痕”的完整报备预检闭环"),
        ("地图更强了", "在线高德标准底图 + 离线示意底图回退；缩放/拖拽/经纬度/精确选点"),
        ("边界更清楚了", "不替代官方审批、不接真实 UOM / RID、所有数据为演示模拟并持续标注"),
    ]
    for i, (lab, txt) in enumerate(downs):
        yy = 4.27 + i * 0.55
        pill(s, lab, 7.0, yy, 1.18, 0.32, "123B57", "9CF1E8", size=9.5)
        add_text(s, txt, 8.3, yy - 0.02, 4.14, 0.46, size=10.2, color="D6EAF7", line_spacing=1.12, valign=MSO_ANCHOR.MIDDLE)
    footer(s, 3)
    notes(s, "定位讲稿：我们把项目精简为个人飞手版，聚焦个人娱乐飞行：输入计划 → 冲突预检 + RID 规则校验 → AI 改方案 + 材料预审 → 演示审批与飞后记录。去掉了企业指挥端、多机排期、应急演练等非个人功能，并按用户要求移除了独立的 RID 检测页签；RID 仍作为预检规则与飞中遥测状态保留。界面升级为 Premium UI v3，空域沙盘升级为在线高德底图+离线回退、可缩放、可拖拽、带实时经纬度与精确选点的地图。边界是不替代 UOM 官方审批、不接真实官方/RID 系统，全部业务数据为演示模拟。")

    # 4 · 个人端 29→98
    s = new_slide(prs)
    header(s, "03 · 个人端核心演示", "从 29 分到 98 分：把 10 小时全天申请改成 1 小时低风险窗口", "默认演示：郑东新区·如意湖文化广场 · 2026-12-20 · Mini 4 Pro · 演示数据", title_size=23.5)
    add_rich(s, [{"runs": [("29", {"size": 38, "color": RED, "bold": True}), ("  →  ", {"size": 28, "color": "7C92A4", "bold": True}), ("98", {"size": 38, "color": GREEN, "bold": True})]}], 0.62, 1.6, 4.05, 0.62)
    add_text(s, "预审评分（模拟口径）· 高风险 → 低风险可提交预审", 0.64, 2.23, 4.0, 0.25, size=10.5, color=MUTED)
    add_rect(s, 0.62, 2.59, 4.02, 0.56, fill=RED_S, line="F2CDCD", radius=0.14)
    add_text(s, "4 阻断 + 3 预警", 0.8, 2.66, 1.95, 0.4, size=13.5, color="B52F35", bold=True, valign=MSO_ANCHOR.MIDDLE)
    add_text(s, "→ 0 冲突 / 0 预警", 2.55, 2.66, 1.95, 0.4, size=13.5, color="0B7D54", bold=True, valign=MSO_ANCHOR.MIDDLE)
    add_text(s, "材料预审：4 / 10 项  →  10 / 10 项通过", 0.64, 3.28, 4.0, 0.25, size=11.2, color="405C72", bold=True)
    add_text(s, "时段跨度：10 小时  →  1 小时（11:15–12:15）", 0.64, 3.58, 4.0, 0.25, size=11.2, color="405C72", bold=True)
    add_text(s, "AI 做了什么（由规则引擎搜索，不是写死答案）", 0.62, 4.03, 4.05, 0.28, size=11.8, color=TEAL_D, bold=True)
    lines = [
        ("改期", "09:00–19:00 → 11:15–12:15：避开 14:00–16:00 临时管制、14:00 后人群密集与 17:00 后 6 级阵风", 0.82),
        ("降高", "150 m → 100 m：符合 Mini 4 Pro / 适飞演示限高 120 m", 0.82),
        ("开 RID", "广播开启 → 四步自检通过：支持 / 实名绑定 / 开启 / 在线", 1.0),
    ]
    yy = 4.4
    for lab, txt, pw in lines:
        add_rect(s, 0.62, yy, 4.02, 0.72, fill=WHITE, line=LINE, radius=0.14)
        pill(s, lab, 0.75, yy + 0.16, pw, 0.33, TEAL_S, TEAL_D, size=9.8)
        add_text(s, txt, 0.75 + pw + 0.11, yy + 0.08, 4.02 - pw - 0.24, 0.6, size=9.7, color="405C72", valign=MSO_ANCHOR.MIDDLE, line_spacing=1.08)
        yy += 0.8
    add_text(s, "备选窗口：12:15–13:15  /  12:30–13:30（同为 98 分）", 0.64, 6.87, 4.0, 0.22, size=9.8, color=MUTED)
    add_pic(s, "shots/04-personal-adopted.png", 4.88, 1.6, 7.86, ratio=1.6)
    add_text(s, "截图：采纳 AI 优化后的个人端实拍 · 左侧计划同步为 11:15–12:15 / 100 m / RID 在线 · 右侧评分 98", 4.9, 6.66, 7.8, 0.24, size=9.3, color=MUTED)
    footer(s, 4)
    notes(s, "个人端讲稿：先点‘开始冲突预检’，29 分、7 项问题、4 个阻断：撞上 14–16 点如意湖临时管制、17 点后 6 级阵风、150 米超过 120 米限高、RID 未开启；还有长时段、人群密集、与既有飞行任务冲突三个预警。AI 给的不是一句话，而是可执行改法：10 小时压成 11:15–12:15 的 1 小时、高度降到 100 米、开启 RID。一键采纳后 98 分、冲突清零，材料预审从 4/10 变成 10/10，可生成辅助报备材料。")

    # 5 · 规则引擎
    s = new_slide(prs)
    header(s, "04 · 核心规则引擎", "五维冲突 + RID：把退回原因前置成可执行检查", "本地确定性引擎 · 每条结论包含数值、原因与建议 · 阈值为演示口径，非法规原文", title_size=25)
    cards = [
        ("B", "动态临时管制", "阻断", "TFR-01 如意湖 14:00–16:00\n时间 × 半径 × 高度三维重叠", RED, RED_S),
        ("C", "任务时空 + 资源占用", "预警 / 阻断", "间隔 15 min · 水平 0.5 km · 垂直 30 m\n与既有任务时空冲突 → 预警", TEAL_D, TEAL_S),
        ("D", "地理环境", "预警 / 阻断", "如意湖人群密集 14:00–18:00\n高校 / 商圈 / 重点管控区 → 预警 / 阻断", AMBER, AMBER_S),
        ("E", "气象与时段", "阻断 / 预警", "17:00 后 6 级阵风 / 能见度 4 km\n个人时段 > 4 小时 → 长时段预警", SKY, BLUE_S),
        ("F", "机型与人员能力", "阻断 / 预警", "限高 150 > 120 m；旧机型不支持 RID\n抗风 / 能见度 / 作业半径 / 保险有效期", VIOLET, VIOLET_S),
        ("A", "静态基础层", "基础校验", "机场净空内圈 / 过渡圈、重点办公区\n重点管控与活动人群区底图校验", "456C84", "EDF3F8"),
    ]
    cw = (12.08 - 2 * 0.18) / 3
    for idx, (letter, name, sev, desc, color, soft) in enumerate(cards):
        col = idx % 3; row = idx // 3
        x = 0.62 + col * (cw + 0.18); y = 1.62 + row * 1.84
        add_rect(s, x, y, cw, 1.7, fill=WHITE, line=LINE)
        add_circle(s, x + 0.2, y + 0.19, 0.42, fill=soft)
        add_text(s, letter, x + 0.2, y + 0.19, 0.42, 0.42, size=15, color=color, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s, name, x + 0.74, y + 0.2, cw - 1.9, 0.32, size=13.2, color=NAVY, bold=True)
        pill(s, sev, x + cw - 1.2, y + 0.2, 1.02, 0.3, soft, color, size=9.2)
        add_text(s, desc, x + 0.22, y + 0.78, cw - 0.4, 0.75, size=11.0, color="405C72", line_spacing=1.22)
    add_rect(s, 0.62, 5.42, 12.08, 0.9, fill=NAVY, line="1F4A64")
    add_text(s, "＋ RID 远程识别（电子车牌）", 0.86, 5.6, 3.4, 0.42, size=14.5, color="79EADF", bold=True)
    add_text(s, "机型支持 · 实名绑定 · 广播开启 · 实时在线  →  任一失败即阻断", 4.15, 5.59, 6.3, 0.45, size=11.8, color="E5F3FB", bold=True, valign=MSO_ANCHOR.MIDDLE)
    pill(s, "飞中：520ms 实时遥测", 10.55, 5.62, 1.93, 0.4, "123B57", "9CF1E8", size=9.3)
    add_rect(s, 0.62, 6.46, 12.08, 0.44, fill="ECF4F8", radius=0.2)
    add_text(s, "预审评分 = clamp(100 − 14×阻断 − 5×预警, 12, 98)　｜　默认示例：100 − 14×4 − 5×3 = 29 分 → 优化后 98 分（上限保留审慎口径）", 0.86, 6.5, 11.6, 0.35, size=10.8, color="35576F", bold=True, valign=MSO_ANCHOR.MIDDLE)
    footer(s, 5)
    notes(s, "规则讲稿：A 静态基础层作为底图校验；真正差异化在 B–F：动态管制、任务时空与资源、地理环境、气象时段、机型与人员能力，再加 RID 四步自检。所有阈值都是演示口径，不是法规原文。评分公式每个阻断扣 14、预警扣 5：默认 4 阻断 3 预警 = 29 分，优化后封顶 98 分，保留以官方为准的审慎含义。")

    # 6 · 精准地图
    s = new_slide(prs)
    header(s, "05 · 地图交互升级", "高德底图 + 放大到 600%：看清冲突边界，精确到 0.00001°", "在线高德标准底图 · 离线自动回退示意底图 · 按钮/滚轮缩放 · 拖拽平移 · 光标 0.00001° · 精确选点", title_size=22.5)
    add_pic(s, "shots/14-personal-map-precise.png", 4.88, 1.6, 7.86, ratio=1.6)
    add_text(s, "截图：高德底图放大 260% 并精确选点后的个人端沙盘 · 自定义点位约 113.74278, 34.78715 · 1/2 km 距离参考圈", 4.9, 6.66, 7.8, 0.24, size=9.2, color=MUTED)
    feats = [
        ("80%–600%", "按钮 / 滚轮缩放，最大 6 倍；缩放锚定光标位置", TEAL, TEAL_S),
        ("拖拽平移", "按住拖动查看任意局部；拖拽不会误触选点", SKY, BLUE_S),
        ("0.00001°", "鼠标悬停实时经纬度 + 十字准星；地图底栏同步显示起降点精确坐标", VIOLET, VIOLET_S),
        ("定位 / 全图", "一键把当前计划点放大到 260% 居中；一键恢复全图 100%", GREEN, GREEN_S),
        ("精确选点", "放大后点击任意位置选点，保存 6 位小数坐标；保留 1 km / 2 km 距离参考圈", AMBER, AMBER_S),
        ("更真实的底图", "在线加载高德标准底图（街道/水系/地标）；离线自动回退离线示意底图，叠加层为演示模拟", "456C84", "EDF3F8"),
    ]
    yy = 1.66
    for title, desc, col, soft in feats:
        add_rect(s, 0.62, yy, 4.04, 0.78, fill=WHITE, line=LINE, radius=0.14)
        pill(s, title, 0.76, yy + 0.2, 1.0 if len(title) <= 8 else 1.1, 0.36, soft, col, size=9.6)
        add_text(s, desc, 1.88 if len(title) <= 8 else 1.98, yy + 0.07, 4.04 - (1.38 if len(title) <= 8 else 1.48), 0.65, size=9.9, color="405C72", valign=MSO_ANCHOR.MIDDLE, line_spacing=1.08)
        yy += 0.85
    footer(s, 6)
    notes(s, "地图讲稿：这次改版升级了两件事：第一，底图在在线时直接加载高德地图标准底图，街道、水系、地标都是真实地图；断网或瓦片失败时自动回退到自绘离线示意底图，空域/RID 叠加层和所有业务数据仍为演示模拟，非测绘成果。第二，可以用右侧按钮或滚轮在 80% 到 600% 之间缩放，缩放锚定光标位置；按住拖拽平移；鼠标移动有十字准星和实时经纬度读数，精确到小数点后 5 位；定位按钮把计划点居中放大到 260%，放大后点击选点保存 6 位小数坐标，并显示 1 公里、2 公里距离参考圈。")

    # 7 · 混合 AI（原 RID 页签界面已按用户要求删除，RID 仍作为预检规则保留）
    s = new_slide(prs)
    header(s, "06 · 混合 AI", "AI 真的在干活：在线增强表达，本地引擎决定事实", "默认离线引擎也能完整演示 · 在线大模型可选 · 6.5 秒超时 / 异常自动回退", title_size=25)
    boxes = [
        ("输入", "一句话 / 表单\n地图精确选点", "EEF5F9", "35576F", 1.72),
        ("本地规则与调度引擎", "确定性：冲突判定 · 评分\n候选搜索 · RID 校验", "0B2238", WHITE, 2.92),
        ("本地结论 + 模板", "问题解释 · 修改清单\n材料/报告（立即可用）", TEAL_S, "1E5560", 2.5),
        ("在线大模型（可选）", "仅润色摘要 ≤190 字\n不得改事实 / 不得承诺通过", VIOLET_S, "463AB8", 2.52),
        ("界面 / 材料", "带引擎标识\n失败自动回退本地", "F1F6F9", "35576F", 1.62),
    ]
    x = 0.62
    for i, (t, d, fill, color, w) in enumerate(boxes):
        add_rect(s, x, 1.66, w, 1.48, fill=fill, line="D5E3ED" if fill not in (NAVY, "0B2238") else "1F4A64", radius=0.11)
        title_col = "7FE9DE" if fill == "0B2238" else (color if fill != VIOLET_S else "463AB8")
        body_col = "D5EAF7" if fill == "0B2238" else ("3B6574" if fill == TEAL_S else ("5449B8" if fill == VIOLET_S else "405C72"))
        add_text(s, t, x + 0.14, 1.8, w - 0.28, 0.3, size=11.6, color=title_col, bold=True, align=PP_ALIGN.CENTER)
        add_text(s, d, x + 0.12, 2.2, w - 0.24, 0.82, size=9.4, color=body_col, align=PP_ALIGN.CENTER, line_spacing=1.2)
        if i < len(boxes) - 1: arrow(s, x + w + 0.04, 2.34, 0.24, 0.22, TEAL)
        x += w + 0.32
    add_rect(s, 0.62, 3.43, 5.94, 3.06, fill=WHITE, line=LINE)
    add_text(s, "AI 在个人版里干的 6 件关键事", 0.86, 3.6, 5.3, 0.32, size=13.2, color=NAVY, bold=True)
    tasks = [
        ("语义解析", "把“周六下午如意湖飞 1 小时 Mini 4 Pro”变成结构化计划"),
        ("冲突推理", "说明与谁冲突、差多少米/分钟，而不是只说“不通过”"),
        ("个人改方案", "在 5 个点位 × 每 15 分钟窗口中搜索：29 → 98"),
        ("RID 规则校验", "机型支持 / 实名绑定 / 广播开启 / 在线状态纳入预检与优化"),
        ("材料与报告", "10 项预审清单、辅助报备单、下载 TXT（非官方）"),
        ("Copilot 问答", "基于当前计划解释退回原因、建议时段、RID 与数据边界"),
    ]
    for i, (lab, txt) in enumerate(tasks):
        yy = 4.03 + i * 0.395
        add_circle(s, 0.86, yy + 0.05, 0.18, fill=TEAL_S)
        add_text(s, str(i + 1), 0.86, yy + 0.04, 0.18, 0.18, size=8.5, color=TEAL_D, bold=True, align=PP_ALIGN.CENTER, valign=MSO_ANCHOR.MIDDLE)
        add_text(s, lab, 1.14, yy - 0.01, 1.08, 0.26, size=10.5, color=TEAL_D, bold=True)
        add_text(s, txt, 2.24, yy - 0.01, 4.05, 0.3, size=10.0, color="405C72")
    add_rect(s, 6.76, 3.43, 5.94, 3.06, fill="F4F8FB", line=LINE)
    add_text(s, "为什么不是“套壳”？", 7.0, 3.6, 5.3, 0.32, size=13.2, color=NAVY, bold=True)
    reasons = [
        ("事实不由 LLM 决定", "冲突、评分、时段、修改方案全部来自本地规则/搜索，可追溯到命中项"),
        ("在线只润色，不越权", "提示词明确：不改事实、不编造官方接口/法条、不承诺通过，≤190 字"),
        ("断网也能完整演示", "默认本地离线；在线 6.5 s 超时/异常自动回退，页面不阻塞"),
        ("隐私默认安全", "API Key 仅存当前浏览器 sessionStorage，直连服务商，不经本项目服务器"),
        ("透明标识", "界面/材料区分“本地离线引擎 / 在线大模型”，并标注演示数据"),
    ]
    for i, (lab, txt) in enumerate(reasons):
        yy = 4.03 + i * 0.47
        add_text(s, "✓", 7.0, yy - 0.01, 0.24, 0.26, size=12, color=GREEN, bold=True)
        add_rich(s, [{"runs": [(lab + "：", {"size": 10.6, "color": "254A60", "bold": True}), (txt, {"size": 10.3, "color": "4A6478"})]}], 7.3, yy - 0.01, 5.15, 0.44, line_spacing=1.08)
    footer(s, 7)
    notes(s, "混合 AI 讲稿：我们的原则是‘先规则、后表达’：自然语言解析、冲突推理、候选搜索、RID 校验、材料生成全部由本地离线引擎产生可执行结果；在线大模型只做可选润色，提示词禁止改事实、禁止承诺通过、禁止编造官方接口或法条，6.5 秒超时或异常自动回退本地。API Key 只存在当前浏览器会话，不上传服务器。即使完全断网，演示也能完整跑完。")

    # 8 · 完成度与五维评审
    s = new_slide(prs)
    header(s, "07 · 完成度与评审对照", "个人版也做透：可运行、可离线、可复现", "高德底图在线加载 · 断网自动回退 · 13 项引擎测试 · 全链路 E2E 0 error · 多分辨率 / XSS / 在线回退 QA", title_size=25)
    tiles = [("682 KB", "单文件成品（内嵌字体/样式/脚本；底图在线）", TEAL, TEAL_S), ("高德底图", "在线加载 · 离线自动回退示意底图", SKY, BLUE_S), ("13 / 13", "引擎单元测试通过", GREEN, GREEN_S), ("14 张", "E2E 验收截图 · 0 控制台错误", VIOLET, VIOLET_S)]
    for i, (val, lab, col, soft) in enumerate(tiles):
        x = 0.62 + (i % 2) * 2.24; y = 1.6 + (i // 2) * 0.98
        add_rect(s, x, y, 2.12, 0.88, fill=WHITE, line=LINE, radius=0.14)
        add_text(s, val, x + 0.16, y + 0.1, 1.85, 0.38, size=20, color=col, bold=True)
        add_text(s, lab, x + 0.16, y + 0.52, 1.85, 0.3, size=8.9, color=MUTED, line_spacing=1.02)
    add_text(s, "五维评审，每一维都有可验证的证据", 0.62, 3.77, 4.8, 0.28, size=12.6, color=NAVY, bold=True)
    dims = [
        ("创新性", "预检 + 改写 + 高德底图精准沙盘 + 飞后闭环，不是又一个报备表单", TEAL, TEAL_S),
        ("实用性", "真实 UOM 退回记录驱动；可复制下载材料/报告；飞后留存记录", GREEN, GREEN_S),
        ("AI 运用", "本地引擎产出可执行方案；在线只润色，离线自动兜底", VIOLET, VIOLET_S),
        ("完成度", "682 KB 单文件离线可跑；13/13 单测；E2E 0 error；高德底图+离线回退；QA 通过", SKY, BLUE_S),
        ("表现力", "高德底图 600% 缩放 + 29→98 + 10h→1h + 进度页实时遥测", AMBER, AMBER_S),
    ]
    yy = 4.12
    for name, ev, col, soft in dims:
        add_rect(s, 0.62, yy, 4.95, 0.43, fill=WHITE, line=LINE, radius=0.15)
        pill(s, name, 0.74, yy + 0.05, 0.86, 0.33, soft, col, size=9.8)
        add_text(s, ev, 1.72, yy + 0.01, 3.75, 0.41, size=9.1, color="35576F", valign=MSO_ANCHOR.MIDDLE, line_spacing=1.0)
        yy += 0.48
    add_text(s, "开源/标准参考（仅概念参考，未复制代码）：InterUSS DSS · WIA-SPACE-021 UTM · Open Drone ID / ASTM F3411 · URML RFC 0291", 0.62, 6.58, 4.95, 0.4, size=7.9, color=MUTED, line_spacing=1.1)
    add_pic(s, "shots/06-personal-material-modal.png", 5.82, 1.6, 6.86, ratio=1.6)
    add_text(s, "截图：辅助报备材料弹窗实拍 · 10 项预审通过后生成，可复制 / 下载 TXT · 明确标注非官方申请表", 5.84, 5.97, 6.78, 0.22, size=9.0, color=MUTED)
    add_text(s, "已完成材料：项目方案 · PRD · 详细说明 · AI 使用说明 · 5 分钟讲稿 · 部署指南 · 封面 · 路演 PPT", 5.84, 6.3, 6.78, 0.22, size=8.9, color="35576F", bold=True)
    add_text(s, "测试可复现：node scripts/build.mjs · test-engine.mjs · e2e.mjs · qa-extra.mjs", 5.84, 6.6, 6.78, 0.22, size=8.6, color=MUTED)
    footer(s, 8)
    notes(s, "完成度与评审讲稿：个人版是约 680 KB 的纯静态单文件，内嵌 HarmonyOS Sans 中文字体子集、样式、脚本与图标；在线时地图加载高德标准底图，断网或瓦片失败自动回退自绘示意底图，核心流程仍可完整运行。质量上 13 项引擎单测通过，全链路 E2E 0 控制台错误，新增地图缩放/拖拽/精确选点的自动化验收；额外 QA 验证了 1920/1366/390 三档无横向溢出、离线可运行、XSS 转义、在线 AI 失败回退。五维评审每一维都有证据：创新是预检+改写+高德底图精准沙盘；实用是真实退回记录驱动；AI 是本地规则/搜索+可选在线润色；完成度是单文件与测试；表现力是 600% 地图和 29→98、10h→1h 的强对比。")

    # 9 · 结尾
    s = new_slide(prs, "081A2D")
    for d, line in [(4.6, "164D66"), (3.4, "15546B"), (2.2, "145C72")]:
        c = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(9.1 + (4.6 - d) / 2), Inches(1.5 + (4.6 - d) / 2), Inches(d), Inches(d))
        c.fill.background(); c.line.color.rgb = rgb(line); c.line.width = Pt(1.2)
    add_text(s, "郑飞通", 0.86, 0.8, 4.6, 0.5, size=24, color=WHITE, bold=True)
    add_text(s, "ZHENGFEI TONG · 个人娱乐飞行报备助手", 0.88, 1.32, 6.0, 0.28, size=10.5, color="6B93AB")
    add_text(s, "让每一次起飞，", 0.86, 2.18, 8.0, 0.85, size=46, color="F3FBFF", bold=True)
    add_text(s, "有备而来。", 0.86, 3.02, 8.0, 0.95, size=56, color="66E6DA", bold=True)
    add_text(s, "个人娱乐飞行报备助手 · UOM 报备前置预审 · 空域冲突预检 · 高德底图精准沙盘", 0.9, 4.18, 10.5, 0.32, size=14, color="AFCBDB")
    nums = [("29 → 98", "个人预审评分"), ("10h → 1h", "长时段压缩为短窗口"), ("80%–600%", "可缩放精准空域沙盘")]
    xx = 0.88
    for val, lab in nums:
        add_text(s, val, xx, 5.08, 3.9, 0.52, size=25, color="79EADF", bold=True)
        add_text(s, lab, xx, 5.63, 3.9, 0.28, size=10.5, color="8FB3C8")
        xx += 4.0
    add_text(s, "谢谢各位评委！欢迎提问与现场体验。", 0.9, 6.28, 8.0, 0.34, size=15, color="F0FAFF", bold=True)
    add_text(s, "郑州航空工业管理学院 × 中源黑客松 2026 · 赛道 04 低空经济与智慧空港", 0.9, 6.75, 10.0, 0.24, size=9.8, color="7398B0")
    add_text(s, "演示数据 · 不替代 UOM 官方审批 · 模拟遥测 · 混合 AI 离线兜底", 0.9, 7.04, 10.0, 0.24, size=9.3, color="5E839C")
    notes(s, "收束：郑飞通个人版只做一件事——帮助个人娱乐飞手在提交前把冲突查清楚、把方案改到位，并在高德精准沙盘上把飞后记录闭环起来。不是替代官方审批，也不做企业调度。个人少一次退回、多一份确定。郑飞通，让每一次起飞，有备而来。谢谢各位评委，欢迎体验。")

    out = SLIDES / "郑飞通-路演.pptx"
    prs.save(str(out))
    print(f"saved: {out} ({out.stat().st_size/1024:.1f} KB), slides={len(prs.slides)}")


if __name__ == "__main__":
    make_deck()
