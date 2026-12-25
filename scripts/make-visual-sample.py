"""Regenerate the visual sample and its CSV template. Requires Pillow."""
import argparse
import csv
from io import BytesIO, StringIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from PIL import Image, ImageDraw


PUBLIC = Path(__file__).resolve().parents[1] / 'public'
SAMPLE = PUBLIC / 'visual-reasoning.zip'
LETTERS = 'ABCD'
OPTION_IMAGES = [f'option_{letter.lower()}_image' for letter in LETTERS]
INK = '#193750'
ACCENT = '#146b69'
WHITE = 'white'
SCALE = 3


def png(image):
    output = BytesIO()
    image.save(output, 'PNG')
    return output.getvalue()


def figure():
    return Image.new('RGB', (140 * SCALE, 100 * SCALE), WHITE)


def scaled(*coordinates):
    return tuple(value * SCALE for value in coordinates)


def filled_shape(data):
    with Image.open(BytesIO(data)) as source:
        image = source.convert('RGB')
    ImageDraw.floodfill(image, scaled(70, 50), (20, 107, 105))
    return image


def circle():
    image = figure()
    ImageDraw.Draw(image).ellipse(scaled(34, 14, 106, 86), outline=INK, width=4 * SCALE)
    return image


def right_triangle():
    image = figure()
    points = [scaled(34, 85), scaled(105, 85), scaled(105, 14)]
    ImageDraw.Draw(image).polygon(points, outline=INK, width=4 * SCALE)
    return image


def dot_at(data, x, y):
    with Image.open(BytesIO(data)) as source:
        image = source.convert('RGB')
    draw = ImageDraw.Draw(image)
    draw.rectangle(scaled(109, 67, 121, 79), fill=WHITE)
    draw.ellipse(scaled(x - 6, y - 6, x + 6, y + 6), fill='black')
    return image


def sets(p, q, p_label, q_label):
    image = figure()
    draw = ImageDraw.Draw(image)
    draw.ellipse(scaled(*q), outline=INK, width=3 * SCALE)
    draw.ellipse(scaled(*p), outline=ACCENT, width=3 * SCALE)
    draw.text(scaled(*p_label), 'P', fill=ACCENT, font_size=19 * SCALE, anchor='mm')
    draw.text(scaled(*q_label), 'Q', fill=INK, font_size=19 * SCALE, anchor='mm')
    return image


def tiles(count):
    image = figure()
    draw = ImageDraw.Draw(image)
    for index in range(count):
        row, column = divmod(index, 5)
        x, y = 14 + 23 * column, 17 + 23 * row
        draw.rectangle(scaled(x, y, x + 19, y + 19), fill=ACCENT,
                       outline=INK, width=2 * SCALE)
    return image


def csv_bytes(headers, questions):
    output = StringIO(newline='')
    writer = csv.DictWriter(output, headers)
    writer.writeheader()
    writer.writerows(questions)
    return output.getvalue().encode('utf-8')


def regenerate(source):
    with ZipFile(source) as archive:
        reader = csv.DictReader(StringIO(archive.read('questions.csv').decode('utf-8-sig')))
        questions = list(reader)
        headers = reader.fieldnames
        images = {name: archive.read(name) for name in archive.namelist()
                  if name.startswith('images/') and not name.endswith('/')}
    if len(questions) != 10 or ''.join(row['answer'] for row in questions) != 'CCBDDBCCDC':
        raise ValueError('Use the ten-question Flight Deck visual sample as the source.')

    def add(name, image):
        path = f'images/{name}.png'
        images[path] = png(image)
        return path

    def options(number, *paths):
        questions[number - 1].update(zip(OPTION_IMAGES, paths, strict=True))

    triangle, diamond, pentagon, hexagon = [
        f'images/shape-{sides}.png' for sides in (3, 4, 5, 6)
    ]
    options(2, diamond, add('solid-triangle', filled_shape(images[triangle])),
            add('solid-diamond', filled_shape(images[diamond])), pentagon)
    options(6, add('circle', circle()), add('right-triangle', right_triangle()),
            pentagon, hexagon)
    dot = images['images/dot.png']
    options(7, *(add(f'dot-{name}', dot_at(dot, x, y)) for name, x, y in [
        ('circle-only', 66, 75), ('square-only', 164, 96),
        ('both', 121, 91), ('outside', 176, 24),
    ]))
    # The original B and D both asserted disjointness. D now shows partial overlap.
    options(8,
            add('sets-q-in-p', sets((9, 12, 131, 88), (60, 28, 112, 72), (39, 50), (86, 50))),
            add('sets-disjoint', sets((8, 20, 64, 80), (76, 20, 132, 80), (36, 50), (104, 50))),
            add('sets-p-in-q', sets((60, 28, 112, 72), (9, 12, 131, 88), (86, 50), (39, 50))),
            add('sets-overlap', sets((8, 19, 86, 81), (54, 19, 132, 81), (37, 50), (103, 50))))
    options(10, *(add(f'tiles-{count}', tiles(count)) for count in range(11, 15)))

    references = set()
    for row in questions:
        options_refs = [row[column] for column in OPTION_IMAGES]
        if not all(options_refs) or len({images[path] for path in options_refs}) != 4:
            raise ValueError('Each question must have four distinct figures.')
        row.update(dict.fromkeys(LETTERS, ''))
        references.update(options_refs)
        if row['question_image']:
            references.add(row['question_image'])

    with ZipFile(SAMPLE, 'w') as archive:
        archive.writestr(ZipInfo('questions.csv'), csv_bytes(headers, questions), ZIP_DEFLATED)
        for path in sorted(references):
            archive.writestr(ZipInfo(path), images[path], ZIP_DEFLATED)
    (PUBLIC / 'image-template.csv').write_bytes(csv_bytes(headers, questions[:1]))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, nargs='?', default=SAMPLE,
                        help='original ZIP (defaults to the checked-in sample)')
    regenerate(parser.parse_args().source)
