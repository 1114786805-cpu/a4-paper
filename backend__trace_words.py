"""Trace what happens to specific words through the full pipeline."""
import fitz
import numpy as np
from PIL import Image
import io
import sys
sys.path.insert(0, r'D:\a4-paper\backend')
from extract_highlights import is_valid_word, detect_yellow_regions, extract_words, match_highlighted_words

pdf_path = r'C:\Users\lx\Desktop\115. P2 - Mind Music 脑海中的音乐(心灵音乐)(1).pdf'
doc = fitz.open(pdf_path)
page = doc[0]  # Page 1

# 1. Extract words
words = extract_words(page)
print(f"Total words extracted: {len(words)}")

# 2. Render
mat = fitz.Matrix(2.0, 2.0)
pix = page.get_pixmap(matrix=mat)
img_data = pix.tobytes('png')
img = Image.open(io.BytesIO(img_data))
regions = detect_yellow_regions(np.array(img))

# 3. Match
matched = match_highlighted_words(words, regions)

# 4. Check specific words
targets = {'earworms', 'screen', 'She', 'back', 'spot', 'loop', 'it'}
for w in matched:
    word = w['word'].strip()
    clean = word.strip('.,!?;:\'"').lower()
    if clean in targets:
        valid = is_valid_word(word)
        print(f"'{word}': overlap={w['overlap']:.2f} highlighted={w['highlighted']} valid={valid} block_width={w['block_width']}")
