"""Regenerate the two downloadable visual templates. Requires Pillow."""
import csv
import io
import math
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from PIL import Image, ImageDraw

public = Path(__file__).resolve().parents[1] / 'public'
images = {}
questions = []
ink = '#193750'
accent = '#146b69'


class DiagramPen:
    # Work in logical units and rasterize at triple resolution for pinch/keyboard zoom.
    scale = 3

    def __init__(self, canvas):
        self.draw = ImageDraw.Draw(canvas)

    def shape(self, method, points, **style):
        scaled = [tuple(c*self.scale for c in p) if isinstance(p, tuple)
                  else p*self.scale for p in points]
        if 'width' in style:
            style['width'] *= self.scale
        method(scaled, **style)

    def polygon(self, points, **style):
        self.shape(self.draw.polygon, points, **style)

    def ellipse(self, points, **style):
        self.shape(self.draw.ellipse, points, **style)

    def rectangle(self, points, **style):
        self.shape(self.draw.rectangle, points, **style)

    def line(self, points, **style):
        self.shape(self.draw.line, points, **style)

    def text(self, position, value, *, fill, font_size):
        self.draw.text(tuple(c*self.scale for c in position), value,
                       fill=fill, font_size=font_size*self.scale)


def diagram(name, size, draw_fn):
    canvas = Image.new('RGB', tuple(n*DiagramPen.scale for n in size), 'white')
    draw_fn(DiagramPen(canvas))
    output = io.BytesIO()
    canvas.save(output, 'PNG')
    key = 'images/' + name + '.png'
    images[key] = output.getvalue()
    return key


def polygon(d, x, y, sides, filled=False, radius=36):
    points = [(x + radius*math.sin(i*2*math.pi/sides),
               y - radius*math.cos(i*2*math.pi/sides)) for i in range(sides)]
    d.polygon(points, fill=accent if filled else None, outline=ink, width=4)


def arrow(d, x, y, turns):
    points = [(-9,32),(9,32),(9,-6),(23,-6),(0,-34),(-23,-6),(-9,-6)]
    for _ in range(turns % 4):
        points = [(-b,a) for a,b in points]
    d.polygon([(x+a,y+b) for a,b in points],fill=ink)


def ask(text, options, answer, explanation, image='', choices=None):
    questions.append([text,*options,'ABCD'[answer],explanation,image,*(choices or ['']*4)])


blank = ['']*4
shapes = [diagram('shape-'+str(n),(140,100),lambda d,n=n:polygon(d,70,50,n)) for n in (3,4,5,6)]
arrows = [diagram('arrow-'+str(i),(140,100),lambda d,i=i:arrow(d,70,50,i)) for i in range(4)]

ask('Which polygon has exactly five sides?',blank,2,'Count the five straight edges of the pentagon.',choices=shapes)
def analogy(d):
    polygon(d,55,55,3); polygon(d,160,55,3,True); polygon(d,305,55,4)
    d.text((95,40),':',fill=ink,font_size=24); d.text((217,40),'::',fill=ink,font_size=24)
    d.text((360,40),':  ?',fill=ink,font_size=24)
ask('Complete the figure analogy.', ['Open diamond','Solid triangle','Solid diamond','Open pentagon'],2,
    'The first pair keeps the outline and fills its interior. Apply that change to the diamond.',
    diagram('analogy',(435,110),analogy))
ask('Which figure belongs to a different class?',blank,1,
    'Three figures have straight sides. The oval has a curved boundary.',
    choices=[shapes[0],diagram('oval',(140,100),lambda d:d.ellipse((23,20,117,80),outline=ink,width=4)),shapes[1],shapes[3]])
def series(d):
    for i in range(3): arrow(d,50+i*100,55,i)
    d.text((337,36),'?',fill=ink,font_size=32)
ask('',blank,3,'The arrow rotates a quarter turn clockwise at each step. After down comes left.',
    diagram('series',(400,110),series),arrows)
def corner(d,i):
    points=[(55,18),(55,52),(90,52)]
    for _ in range(i): points=[(110-y,x) for x,y in points]
    d.line(points,fill=ink,width=5)
corners=[diagram('corner-'+str(i),(112,112),lambda d,i=i:corner(d,i)) for i in range(4)]
def missing(d):
    d.line([(145,75),(145,20),(45,20),(45,120),(112,120)],fill=ink,width=5)
    d.rectangle((109,72,176,144),outline='#9aaab3',width=2)
ask('Which corner completes the outlined square?',blank,3,
    'The lower-right corner connects the right edge above to the bottom edge on the left.',
    diagram('missing',(220,160),missing),corners)
def embedded(d):
    d.rectangle((40,20,160,140),outline=ink,width=4)
    d.line((40,140,160,20),fill=ink,width=4)
ask('Which shape can be traced using three existing straight segments?', ['Circle','Right triangle','Regular pentagon','Regular hexagon'],1,
    'Two adjacent sides of the square and its diagonal form a right triangle.',diagram('embedded',(200,160),embedded))
def regions(d):
    d.ellipse((25,12,145,132),outline=ink,width=4);d.rectangle((100,45,200,145),outline=accent,width=4)
    d.ellipse((109,67,121,79),fill='black')
ask('Where is the dot?', ['Circle only','Square only','Inside both','Outside both'],2,
    'The dot lies to the right of the square’s left edge and inside the circle.',diagram('dot',(230,165),regions))
def venn(d):
    d.ellipse((15,12,250,145),outline=ink,width=4);d.ellipse((60,40,150,112),outline=accent,width=4)
    d.text((12,152),'Which statement must hold?',fill=ink,font_size=17)
    d.text((94,60),'P',fill=ink,font_size=22);d.text((180,56),'Q',fill=ink,font_size=22)
ask('', ['Every Q is P','No P is Q','Every P is Q','P and Q are disjoint'],2,
    'The P region lies entirely inside Q.',diagram('sets',(270,192),venn))
ask('Rotate the arrow shown by 180 degrees. Which direction results?',
    ['North','East','South','West'],3,'Half a turn sends an east-pointing arrow west.',arrows[1],arrows)
ask('A pattern adds three tiles each time. After 4, 7 and 10 tiles, how many come next?',
    ['11','12','13','14'],2,'Add three to ten to obtain thirteen.')

headers=['question','A','B','C','D','answer','explanation','question_image',*[f'option_{c}_image' for c in 'abcd']]
def csv_text(rows):
    output=io.StringIO(newline='')
    writer=csv.writer(output);writer.writerow(headers);writer.writerows(rows)
    return output.getvalue()
(public/'image-template.csv').write_bytes(csv_text(questions[:1]).encode())
with ZipFile(public/'visual-reasoning.zip','w',ZIP_DEFLATED) as archive:
    archive.writestr('questions.csv',csv_text(questions))
    for name in sorted({ref for row in questions for ref in row[7:] if ref}):
        archive.writestr(name,images[name])

