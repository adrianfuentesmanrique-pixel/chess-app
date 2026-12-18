# page.sh NN -> scratchpad/pNN.jpg with moves 1-23 | 24-46 | 47-70
S="C:/Users/Adrian/AppData/Local/Temp/claude/7e743585de8e324a/c7cde5c0-0003-4000-8000-000000000003/scratchpad"
B="C:/Users/Adrian/SheetTrain/boxes/sheet-$1.npz"
python readpage.py $B $S/x1.jpg 1 23 && python readpage.py $B $S/x2.jpg 24 46 && python readpage.py $B $S/x3.jpg 47 70
python -c "
from PIL import Image
ims=[Image.open('$S/x%d.jpg'%i) for i in (1,2,3)]
o=Image.new('L',(sum(i.width for i in ims)+20,max(i.height for i in ims)),255);x=0
for i in ims: o.paste(i,(x,0)); x+=i.width+10
o.save('$S/p$1.jpg')"
