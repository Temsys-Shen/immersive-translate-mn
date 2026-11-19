
from PIL import Image
im=Image.open('/Users/shenshichao/.dsh/attachments/v1/objects/0b/0b264ab2e6cfef1c0f2b3826fc1ba3f11c67f5631976ecb4bbe4ff0df2fc4d8d')
print(im.size)
im.crop((80,330,2100,560)).save('/Users/shenshichao/Projects/immersive-translate/tmp/ghost.png')
