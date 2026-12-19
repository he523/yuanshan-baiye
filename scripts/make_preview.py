from PIL import Image
import pathlib
root = pathlib.Path(r'C:/Users/VOS_User/Documents/COMMON/yuanshan_web')
pairs = [('_qa/fix/prod-hero-calm.png','docs/preview.jpg',1440),('_qa/fix/prod-mobile-calm.png','docs/preview-mobile.jpg',390)]
for src,dst,w in pairs:
    im = Image.open(root/src).convert('RGB')
    if im.width > w:
        im = im.resize((w, round(im.height*w/im.width)), Image.LANCZOS)
    im.save(root/dst, quality=82, optimize=True)
    print(dst, im.size, (root/dst).stat().st_size)