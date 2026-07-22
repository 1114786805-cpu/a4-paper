"""Granular check on each word's detection status."""
import fitz
import numpy as np
from PIL import Image
import io
import sys
sys.path.insert(0, r'D:\a4-paper\backend')
from extract_highlights import is_valid_word, detect_yellow_regions

pdf_path = r'C:\Users\lx\Desktop\115. P2 - Mind Music 脑海中的音乐(心灵音乐)(1).pdf'
doc = fitz.open(pdf_path)
page = doc[0]  # Page 1

# Get all words
words = page.get_text('words')
word_list = [{'word': w[4], 'bbox': (w[0], w[1], w[2], w[3])} for w in words]

# Render
mat = fitz.Matrix(2.0, 2.0)
pix = page.get_pixmap(matrix=mat)
img_data = pix.tobytes('png')
img = Image.open(io.BytesIO(img_data))
regions = detect_yellow_regions(np.array(img))
print(f"Page 1: {len(regions)} highlight regions")

# Check specific words
target_words = ['earworms', 'screen', 'She', 'back', 'spot', 'loop?', 'it']
for tw in target_words:
    for w in word_list:
        if w['word'].strip().lower() == tw.lower().strip('?.,!;:'):
            wx0, wy0, wx1, wy1 = w['bbox']
            w_area = max((wx1 - wx0) * (wy1 - wy0), 1)
            best_overlap = 0.0
            for r in regions:
                ix0 = max(wx0, r[0])
                iy0 = max(wy0, r[1])
                ix1 = min(wx1, r[2])
                iy1 = min(wy1, r[3])
                if ix0 < ix1 and iy0 < iy1:
                    overlap = (ix1 - ix0) * (iy1 - iy0) / w_area
                    best_overlap = max(best_overlap, overlap)
            valid = is_valid_word(w['word'])
            print(f"'{w['word']}': bbox=({wx0:.0f},{wy0:.0f})-({wx1:.0f},{wy1:.0f}) overlap={best_overlap:.2f}, valid={valid}")
