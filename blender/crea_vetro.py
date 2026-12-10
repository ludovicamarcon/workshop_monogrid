# Genera la mappa di rilievo del vetro con Blender: ondulazioni morbidissime del vetro soffiato, senza graffi. Le immagini si ripetono senza giunture.
# Uso:  Blender -b --python blender/crea_vetro.py
import bpy, numpy as np, os
rng = np.random.default_rng(7)
N = 1024
OUT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sound-lab', 'strudel-tool', 'textures', 'vetro'))
u, v = np.meshgrid(np.arange(N) / N, np.arange(N) / N)
h = np.zeros((N, N))
for _ in range(14):                                   # ondulazioni: seni a frequenza intera = ripetizione perfetta
    kx, ky = rng.integers(1, 7, 2); ph = rng.uniform(0, 6.283, 2)
    h += rng.uniform(.4, 1) / (kx + ky) * np.sin(2 * np.pi * (kx * u + ky * v) + ph[0] + 1.5 * np.sin(2 * np.pi * (ky * u - kx * v) + ph[1]))
h /= np.abs(h).max()
sc = np.zeros((N, N))
for _ in range(40):                                   # graffi sottili
    a = rng.uniform(0, np.pi); L = rng.uniform(.04, .15); cx, cy = rng.uniform(0, 1, 2)
    d = ((u - cx + .5) % 1 - .5) * np.sin(a) - ((v - cy + .5) % 1 - .5) * np.cos(a)
    t = ((u - cx + .5) % 1 - .5) * np.cos(a) + ((v - cy + .5) % 1 - .5) * np.sin(a)
    sc = np.maximum(sc, np.exp(-(d / .0009) ** 2) * (np.abs(t) < L))
height = h * .004          # solo ondulazioni leggerissime, niente graffi (sc resta calcolato ma non usato)
gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * N * .5
gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * N * .5
nz = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1)
normal = np.dstack([-gx * nz * .5 + .5, -gy * nz * .5 + .5, nz * .5 + .5])
rough = np.clip(.04 + sc * .35 + (h * .5 + .5) * .04, 0, 1)
def salva(arr, nome, rgb=True):
    im = bpy.data.images.new(nome, N, N, alpha=True); im.colorspace_settings.name = 'Non-Color'
    a = np.dstack([arr, np.ones((N, N))]) if rgb else np.dstack([arr, arr, arr, np.ones((N, N))])
    im.pixels = a[::-1].ravel().tolist() if False else a.ravel().tolist()
    im.file_format = 'JPEG'; im.filepath_raw = os.path.join(OUT, nome + '.jpg'); im.save()
salva(normal, 'normal'); salva(rough, 'roughness', rgb=False)
print('VETRO FATTO')
