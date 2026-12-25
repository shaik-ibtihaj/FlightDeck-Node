"""Build the mixed ZIP and synchronize the browser practice CSV. Requires Pillow."""
import csv
import json
import math
from io import BytesIO, StringIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from PIL import Image, ImageDraw


PUBLIC = Path(__file__).resolve().parents[1] / 'public'
LETTERS = 'ABCD'
HEADERS = ['question', *LETTERS, 'answer', 'explanation', 'question_image',
           *(f'option_{letter}_image' for letter in LETTERS.lower())]
INK, TEAL, GOLD, GRID = '#193750', '#146b69', '#efbd63', '#c7d5dc'
SCALE = 3


class Figure:
    def __init__(self, width=150, height=110):
        self.image = Image.new('RGB', (width * SCALE, height * SCALE), 'white')
        self.draw = ImageDraw.Draw(self.image)

    def line(self, points, color=INK, width=3):
        self.draw.line([(x * SCALE, y * SCALE) for x, y in points], fill=color,
                       width=width * SCALE, joint='curve')

    def polygon(self, points, fill=None):
        self.draw.polygon([(x * SCALE, y * SCALE) for x, y in points],
                          fill=fill, outline=INK, width=3 * SCALE)

    def box(self, coordinates, fill=None, outline=INK, width=2):
        self.draw.rectangle(tuple(n * SCALE for n in coordinates), fill=fill,
                            outline=outline, width=width * SCALE)

    def oval(self, coordinates, fill=None, outline=INK, width=3):
        self.draw.ellipse(tuple(n * SCALE for n in coordinates), fill=fill,
                          outline=outline, width=width * SCALE)

    def text(self, x, y, value, size=14, anchor='mm', color=INK):
        self.draw.text((x * SCALE, y * SCALE), value, fill=color,
                       font_size=size * SCALE, anchor=anchor)

    def png(self):
        output = BytesIO()
        self.image.save(output, 'PNG')
        return output.getvalue()


def polygon(figure, sides, x=75, y=55, radius=37, solid=False):
    figure.polygon([(x + radius * math.sin(i * math.tau / sides),
                     y - radius * math.cos(i * math.tau / sides))
                    for i in range(sides)], TEAL if solid else None)


def arrow(figure, direction, x=75, y=55, radius=1):
    points = [(-9, 31), (9, 31), (9, -5), (22, -5), (0, -33), (-22, -5), (-9, -5)]
    for _ in range(direction):
        points = [(-b, a) for a, b in points]
    figure.polygon([(x + radius * a, y + radius * b) for a, b in points], INK)


def flag(figure, horizontal=False, vertical=False):
    def point(x, y):
        return (150 - x if horizontal else x, 110 - y if vertical else y)

    figure.line([point(42, 87), point(42, 23)], width=4)
    figure.polygon([point(42, 23), point(102, 36), point(42, 53)])
    x, y = point(70, 68)
    figure.oval((x - 6, y - 6, x + 6, y + 6), TEAL, TEAL)


def tile_grid(figure, count, x, y, tile=15):
    for index in range(count):
        row, col = divmod(index, 5)
        left, top = x + col * (tile + 4), y + row * (tile + 4)
        figure.box((left, top, left + tile, top + tile), TEAL, width=1)


def axes(figure, left, right, top, bottom, ticks, step):
    for value in ticks:
        y = bottom - value * step
        figure.line([(left, y), (right, y)], GRID, 1)
        figure.text(left - 10, y, str(value), anchor='rm')
    figure.line([(left, top), (left, bottom), (right, bottom)])


def write_sample():
    rows, media = [], {}

    def image(draw, size=(150, 110)):
        figure = Figure(*size)
        draw(figure)
        data = figure.png()
        path = f'images/figure-{len(media) + 1:03}.png'
        media[path] = data
        return path

    def ask(question, options, key, explanation, prompt='', figures=None):
        rows.append([question, *options, key, explanation, prompt, *(figures or [''] * 4)])

    def visual(question, figures, key, explanation, prompt=''):
        ask(question, [''] * 4, key, explanation, prompt, figures)

    # 1–5. General knowledge
    ask('Which planet is known as the Red Planet?', ['Venus', 'Mars', 'Jupiter', 'Mercury'], 'B',
        'Iron oxide in dust on Mars gives the planet its reddish appearance.')
    ask('Which is Earth’s largest ocean by surface area?', ['Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean', 'Pacific Ocean'], 'D',
        'The Pacific Ocean covers the largest surface area of Earth’s oceans.')
    ask('Which gas makes up the largest share of Earth’s dry atmosphere?', ['Nitrogen', 'Oxygen', 'Argon', 'Carbon dioxide'], 'A',
        'Nitrogen accounts for about 78% of dry air by volume.')
    ask('What is the SI unit of force?', ['Joule', 'Watt', 'Newton', 'Pascal'], 'C',
        'The newton measures force. One newton accelerates a 1 kg mass at 1 m/s².')
    ask('Which sport uses a shuttlecock?', ['Squash', 'Badminton', 'Tennis', 'Table tennis'], 'B',
        'Badminton players hit a shuttlecock over a net using rackets.')

    # 6–10. Mathematics and quantitative aptitude
    ask('Evaluate (84 ÷ 7) + 3 × 5.', ['19', '25', '75', '27'], 'D',
        'Calculate 84 ÷ 7 = 12 and 3 × 5 = 15 first. Their sum is 27.')
    ask('A library had 150 members. Membership increased by 20%. How many members are there now?',
        ['180', '170', '175', '200'], 'A', 'Twenty percent of 150 is 30. Adding 30 gives 180.')
    ask('Two amounts are in the ratio 3:5 and total 64. What is the smaller amount?',
        ['16', '20', '24', '40'], 'C', 'There are eight equal parts of 8 each. The smaller amount has three parts, or 24.')
    ask('What value of x satisfies 3x + 7 = 34?', ['8', '9', '7', '10'], 'B',
        'Subtract 7 from both sides to get 3x = 27. Divide by 3 to get x = 9.')
    ask('A triangle has base 12 cm and perpendicular height 7 cm. What is its area?',
        ['19 cm²', '84 cm²', '38 cm²', '42 cm²'], 'D', 'Half the product of the base and height is ½ × 12 × 7 = 42 cm².')

    # 11–15. Logical reasoning
    ask('In the series 3, 7, 15, 31, each step doubles the term and adds the same number. What comes next?',
        ['63', '47', '62', '64'], 'A', 'Each term is twice the previous term plus 1. Doubling 31 and adding 1 gives 63.')
    ask('A glove is worn on a hand. A sock is worn on which body part?',
        ['Ankle', 'Knee', 'Foot', 'Elbow'], 'C', 'The relationship is a garment and the body part it primarily covers.')
    ask('If each letter is shifted one place forward in the alphabet, CAT becomes DBU. What does DOG become?',
        ['EOG', 'DPH', 'FOH', 'EPH'], 'D', 'D becomes E, O becomes P, and G becomes H.')
    ask('Which number is the odd one out because it is a perfect cube?',
        ['16', '27', '36', '49'], 'B', '27 is 3³. The other choices are perfect squares: 4², 6² and 7².')
    ask('All library volunteers attend orientation. Mina is a library volunteer. What must be true?',
        ['Mina attends orientation.', 'Mina works on Mondays.', 'Mina is the only volunteer.', 'Mina leads the orientation.'], 'A',
        'The rule applies to every volunteer, so it applies to Mina. Her schedule and role do not follow from the statements.')

    # 16–20. Visual and non-verbal reasoning
    arrows = [image(lambda f, direction=direction: arrow(f, direction)) for direction in range(4)]

    def sequence(f):
        for i in range(3):
            arrow(f, i, 53 + i * 88, 54, 0.8)
        f.text(319, 54, '?', 30)

    visual('Which arrow completes the clockwise quarter-turn sequence?',
           arrows, 'D', 'The arrows point up, right and down. The next clockwise quarter-turn points left.',
           image(sequence, (373, 108)))

    corners = [[(56, 28), (56, 75), (103, 75)], [(97, 75), (97, 28), (50, 28)],
               [(97, 28), (97, 75), (50, 75)], [(56, 75), (56, 28), (103, 28)]]
    corner_images = [image(lambda f, points=points: f.line(points, width=5)) for points in corners]

    def missing_corner(f):
        f.line([(146, 91), (146, 28), (44, 28), (44, 130), (108, 130)], width=4)
        f.box((108, 91, 169, 153), outline=GRID)

    visual('Which corner fits inside the outlined gap to complete the square?',
           corner_images, 'C', 'The lower-right corner joins an edge extending upward to an edge extending left.',
           image(missing_corner, (213, 174)))
    triangle, diamond, pentagon, hexagon = [image(lambda f, n=n: polygon(f, n)) for n in (3, 4, 5, 6)]
    oval = image(lambda f: f.oval((28, 29, 122, 81)))
    visual('Which figure has a curved boundary while the others have only straight edges?',
           [triangle, oval, diamond, hexagon], 'B', 'The oval is curved. The triangle, diamond and hexagon have straight sides.')
    visual('Which arrow results when the arrow shown is rotated by 180°?',
           [arrows[3], arrows[0], arrows[1], arrows[2]], 'A', 'A half-turn takes a right-pointing arrow to the left.',
           arrows[1])

    def mirror_prompt(f):
        flag(f)
        for y in range(8, 100, 12):
            f.line([(150, y), (150, y + 6)], TEAL, 2)

    flags = [image(lambda f, h=h, v=v: flag(f, h, v)) for h, v in
             [(False, False), (True, True), (True, False), (False, True)]]
    visual('Which figure is the mirror image across the dotted vertical line?',
           flags, 'C', 'A vertical mirror reverses left and right. The flag stays above the dot.',
           image(mirror_prompt, (187, 110)))

    # 21–25. Diagram and data interpretation
    def bars(f):
        f.text(225, 21, 'Books borrowed', 18)
        axes(f, 55, 398, 47, 187, range(0, 36, 5), 4)
        for x, day, value in zip([104, 185, 266, 347], ['Mon', 'Tue', 'Wed', 'Thu'], [20, 15, 25, 30]):
            f.box((x - 23, 187 - value * 4, x + 23, 186), TEAL)
            f.text(x, 201, day)
    ask('How many more books were borrowed on Thursday than on Tuesday?',
        ['5', '10', '15', '20'], 'C', 'Thursday’s bar is 30 books and Tuesday’s is 15, so the difference is 15.',
        image(bars, (438, 224)))

    def pie(f):
        f.text(205, 21, 'How 80 pupils travel to school', 18)
        for start, end, color in [(90, 270, TEAL), (270, 360, GOLD), (0, 90, '#acc7dc')]:
            f.draw.pieslice((31*SCALE, 44*SCALE, 183*SCALE, 196*SCALE), start, end,
                            fill=color, outline=INK, width=2*SCALE)
        for y, color, label in [(83, TEAL, 'Walk · 50%'), (120, GOLD, 'Bus · 25%'), (157, '#acc7dc', 'Cycle · 25%')]:
            f.box((224, y - 9, 242, y + 9), color)
            f.text(253, y, label, 16, 'lm')
    ask('How many of the 80 pupils travelled to school by bus?',
        ['15', '20', '25', '40'], 'B', 'The bus slice is 25% of 80 pupils. One quarter of 80 is 20.',
        image(pie, (410, 215)))

    def table(f):
        f.text(207, 23, 'Club membership', 18)
        cells = [('Club', 'Term 1', 'Term 2'), ('Chess', '12', '15'), ('Art', '15', '21'),
                 ('Drama', '18', '20'), ('Music', '14', '18')]
        for i, row in enumerate(cells):
            top = 42 + i * 31
            f.box((18, top, 395, top + 31), '#e9f4f3' if i == 0 else 'white', GRID, 1)
            for j, value in enumerate(row):
                f.text(80 + 126 * j, top + 15, value)
        for x in (143, 269):
            f.line([(x, 42), (x, 197)], GRID, 1)
    ask('Which club had the largest increase in membership from Term 1 to Term 2?',
        ['Chess', 'Music', 'Drama', 'Art'], 'D', 'The increases for chess, art, drama and music were 3, 6, 2 and 4. Art increased the most.',
        image(table, (414, 215)))

    def angles(f):
        left, right, bottom = 55, 246, 165
        slope = math.tan(math.radians(65))
        apex_x = (right * slope + left) / (1 + slope)
        f.polygon([(left, bottom), (right, bottom), (apex_x, bottom - (apex_x - left))])
        f.text(104, 147, '45°')
        f.text(217, 147, '65°')
        f.text(apex_x - 4, 71, 'x')
    ask('The diagram labels two interior angles of a triangle. What is angle x?',
        ['70°', '65°', '80°', '110°'], 'A', 'The angles sum to 180°. Subtracting 45° and 65° leaves 70°.',
        image(angles, (315, 174)))

    def line_graph(f):
        f.text(229, 21, 'Water in a tank (litres)', 18)
        axes(f, 60, 405, 47, 184, range(0, 36, 5), 3.8)
        points = [(79 + 100 * hour, 184 - 3.8 * value) for hour, value in enumerate([12, 20, 18, 30])]
        f.line(points, TEAL, 3)
        for hour, ((x, y), value) in enumerate(zip(points, [12, 20, 18, 30])):
            f.oval((x - 4, y - 4, x + 4, y + 4), TEAL, TEAL)
            f.text(x, y - 13, str(value), 13)
            f.text(x, 198, str(hour))
        f.text(226, 219, 'Hours after opening', 13)
    ask('Between which two consecutive readings did the amount of water increase the most?',
        ['Hours 0 and 1', 'Hours 1 and 2', 'The increases were equal', 'Hours 2 and 3'], 'D',
        'The changes were +8, −2 and +12 litres, so the greatest rise was from hour 2 to hour 3.',
        image(line_graph, (435, 237)))

    # 26–30. Mixed question formats
    visual('Which polygon has exactly five sides?', [triangle, diamond, pentagon, hexagon], 'C',
           'A pentagon has five straight sides.')

    def regions(f):
        f.oval((25, 13, 146, 134))
        f.box((101, 45, 201, 145), outline=TEAL, width=3)
        f.oval((111, 67, 123, 79), INK)
    ask('Where is the dot relative to the circle and the square?',
        ['Inside the circle only', 'Inside the square only', 'Inside both shapes', 'Outside both shapes'], 'C',
        'The dot lies inside both boundaries, in the overlap.', image(regions, (227, 162)))

    solid_triangle = image(lambda f: polygon(f, 3, solid=True))
    solid_diamond = image(lambda f: polygon(f, 4, solid=True))

    def analogy(f):
        polygon(f, 3, 48, 54, 30)
        polygon(f, 3, 142, 54, 30, True)
        polygon(f, 4, 277, 54, 30)
        arrow(f, 1, 94, 54, 0.31)
        f.text(208, 54, '::', 20)
        arrow(f, 1, 331, 54, 0.31)
        f.text(373, 54, '?', 25)
    visual('Apply the same change to the last shape. Which figure completes the analogy?',
           [solid_diamond, solid_triangle, diamond, pentagon], 'A',
           'The first change fills the interior without altering the outline. Filling the open diamond gives the solid diamond.',
           image(analogy, (414, 109)))

    def rectangle(f, width, height):
        left = 65 - width * 9
        right = 65 + width * 9
        top, bottom = 28, 28 + height * 18
        f.box((left, top, right, bottom), outline=TEAL, width=3)
        f.text(65, bottom + 16, f'{width} cm', 14)
        f.text(right + 7, (top + bottom) / 2, f'{height} cm', 12, 'lm')
    ask('Which option represents a shape with a perimeter of 14 cm?',
        ['Square with side 3 cm', '', 'Rectangle', 'Equilateral triangle with side 6 cm'], 'B',
        'The 5 cm by 2 cm rectangle has perimeter 2 × (5 + 2) = 14 cm. The other perimeters are 12 cm, 12 cm and 18 cm.',
        figures=['', image(lambda f: rectangle(f, 5, 2), (163, 110)),
                 image(lambda f: rectangle(f, 4, 2), (163, 110)), ''])

    def frames(f):
        for i, count in enumerate([4, 7, 10]):
            x = 25 + i * 120
            tile_grid(f, count, x, 30)
            f.text(x + 45, 92, f'Frame {i + 1}')
        f.text(383, 49, '?', 23)
    tile_counts = [11, 13, 12, 14]
    ask('Each new frame adds three tiles. Which option shows the next frame and its correct tile count?',
        [f'{count} tiles' for count in tile_counts], 'B',
        'The frames contain 4, 7 and 10 tiles. Adding three to the third frame gives 13 tiles.',
        image(frames, (413, 110)),
        [image(lambda f, count=count: tile_grid(f, count, 25, 24)) for count in tile_counts])

    output = StringIO(newline='')
    writer = csv.writer(output)
    writer.writerow(HEADERS)
    writer.writerows(rows)
    with ZipFile(PUBLIC / 'mixed-question-paper.zip', 'w') as archive:
        archive.writestr(ZipInfo('questions.csv'), output.getvalue().encode('utf-8'), ZIP_DEFLATED)
        for path, data in media.items():
            archive.writestr(ZipInfo(path), data, ZIP_DEFLATED)


if __name__ == '__main__':
    write_sample()
    sample = (PUBLIC / 'sample.csv').read_text(encoding='utf-8')
    (PUBLIC / 'sample.js').write_bytes(f'const sample={json.dumps(sample)}\n'.encode('utf-8'))
