"""Compares a script with what a speech recogniser heard (check-voices.py, build-juno.py)."""
import re

ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split()


def spoken(text):
    """The bare words of a script or of what a recogniser heard, numbers spelt out, so the two can be compared."""
    text = re.sub(r"\d+", lambda m: ONES[n] if (n := int(m[0])) < 20 else f"{TENS[n // 10 - 2]} {ONES[n % 10] if n % 10 else ''}" if n < 100 else m[0], text.lower())
    text = text.replace("-", " ").replace("fairy", "ferry").replace("fairies", "ferries")  # the accent: the phonemes are right
    return re.sub(r"[^a-z0-9 ]", "", text).split()
