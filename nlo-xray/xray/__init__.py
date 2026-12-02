"""NLO X-Ray Reader - local cephalometric tracing, measurements, skeletal class and CVM stage.

Everything runs on the office PC: images, tracings and what the app learns from them never leave it. The network
it starts from (xray/base) was trained elsewhere, on public x-rays only, and comes with the program. The one exception is the
AI summary (xray/ai_summary.py): on a click it sends the tracing's numbers - no name, dates or picture - to the
office's AISA.
"""
__version__ = "1.12.0"
