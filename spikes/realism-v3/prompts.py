"""Fixed wordings of the bake-off (3 Dec 2026). HAIR comes from the on-device scan's description."""
HAIR = 'dark blonde hair with lighter ends, a full fringe, tied up in a bun with loose strands at the sides'
BASE = 'She wears a plain stone-grey knee-length t-shirt dress with short sleeves. '

# Stage I: one studio portrait from the head picture(s) of the scan.
IDENTITY = ('A real studio portrait photograph, head and shoulders, of exactly the woman in the reference image(s): the same face and identity, '
            'the same face shape and full cheeks, nose, eyes, eyebrows, mouth and skin with its natural texture and colour, the same hair (' + HAIR + '). '
            'Do not beautify, slim or change her age. She looks straight into the camera, head upright and level, a relaxed friendly expression, '
            'photographed from two metres with an 85 mm lens (no wide-angle distortion), soft even studio light from the front, plain cream backdrop. '
            'She wears a plain stone-grey crew-neck t-shirt. Ignore any clothing, hands or background in the reference.')

# Stage II: the whole person in one exposure. Image 1 = portrait (or head cut-out), image 2 = the 3D figure.
AVATAR = ('A real full-length studio photograph of the woman in image 1: exactly her face, identity, skin and hair (' + HAIR + '), not beautified. '
          'Use image 1 only for her head. ' + BASE +
          'She stands exactly like the figure in image 2: same pose with arms slightly away from the body, the same body shape, width and proportions, '
          'the same framing with the full body in frame from head to both bare feet. Her head is upright, facing the camera, in natural proportion: '
          'about one eighth of her height, like the head of the figure in image 2. Plain cream studio backdrop with a soft floor, soft even light. '
          'One coherent photograph taken with one camera: the same light and skin on her face, neck, arms and legs, natural skin texture, do not slim her.')

# Approach 2, step 1: the body from the 3D figure alone (image to image).
BODY = ('A real full-length studio photograph of a woman standing barefoot, arms slightly away from the body, facing the camera, wearing a plain grey '
        'fitted tank top and grey briefs. Natural fair skin with real texture, real hands and feet, %s, plain cream studio backdrop, soft even light, 85 mm lens.')

# Head only, in the light of an existing photo. Image 1 = crop of the photo's head and shoulders, image 2 = the portrait.
HEAD = ('Edit image 1: replace the head of the person with the head of the woman in image 2: exactly her face, identity, skin and hair (' + HAIR + '), '
        'not beautified. Keep the head the same size and in the same place as in image 1, upright and facing the camera. Keep the neck, shoulders, '
        'clothing, backdrop, framing and the light of image 1 exactly; the skin of her face must match the neck and shoulders. One coherent photograph.')

# Face detail: image 1 = enlarged head crop of the avatar, image 2 = the portrait.
DETAIL = ('Image 1 is an enlarged crop of a photograph. Keep it exactly: the same framing, head position and size, hair outline, neck, clothing, backdrop '
          'and light. Only make the face sharper and exactly the face of the woman in image 2: her eyes, nose, mouth, cheeks and skin texture, '
          'not beautified. Do not move or resize anything.')

# The same with the three pictures of the head scan: images 1 to 3 = front, turned one way, turned the other; image 4 = the 3D figure.
AVATAR3 = AVATAR.replace('the woman in image 1:', 'the woman in images 1, 2 and 3 (the same woman from the front and turned to each side):') \
    .replace('Use image 1 only for her head.', 'Use images 1 to 3 only for her head.').replace('the figure in image 2', 'the figure in image 4')
# Test input only: a turned view of the reference (the real ones come from the camera).
TURN = ('The same photograph of exactly the same woman, same hair, same light and backdrop, with her head turned about 30 degrees to her %s; '
        'keep her identity, face shape and hair exactly, plain cream backdrop, head and hair only, no shoulders or clothing.')
# Variant with the figure first: image 1 = the 3D figure, images 2 to 4 = the head from the front and both sides.
AVATAR3F = ('Turn image 1 into a real full-length studio photograph: keep the pose with the arms slightly away from the body, the body shape, width, '
            'proportions and the full-body framing of the figure in image 1 exactly. The person is the woman in images 2, 3 and 4 (the same woman from the '
            'front and turned to each side): exactly her face, identity, skin and hair (' + HAIR + '), not beautified; use those images only for her head. '
            'She faces the camera, head upright, in natural proportion (about one eighth of her height). ' + BASE +
            'Barefoot, plain cream studio backdrop with a soft floor, soft even light. One coherent photograph taken with one camera: the same light and '
            'skin on her face, neck, arms and legs, natural skin texture, do not slim her.')

# Head-size wordings (the founder: the head of the first pick is a touch too large; measured 1.10 to 1.17).
_OLD = ('Her head is upright, facing the camera, in natural proportion: about one eighth of her height, like the head of the figure in image 2. ')
AVATAR_H1 = AVATAR.replace(_OLD, 'Her head is upright, facing the camera, and exactly as small as the head of the figure in image 2: she is eight heads tall, '
                           'so her face is small in the frame and her shoulders are clearly much wider than her head. ')
AVATAR_H2 = AVATAR.replace(_OLD, 'Her head is upright, facing the camera. Match the head of the figure in image 2 in size and position exactly: the same '
                           'distance from chin to crown, the same width; do not enlarge the head. ')
assert AVATAR_H1 != AVATAR and AVATAR_H2 != AVATAR

# The page's scan read "chin-length wavy hair" where the photo shows a bun, and the model followed the words (4 Dec 2026):
# with a head picture the hair is no longer described, only pointed at. SKIN is the scan's skin and eye words.
SKIN = 'light skin with a rosy, pink undertone, blue eyes'
AVATAR_FINAL = AVATAR_H2.replace('exactly her face, identity, skin and hair (' + HAIR + '), not beautified.',
                                 'exactly her face, identity and skin (' + SKIN + '), not beautified, and her hair exactly as in image 1: the same colour, '
                                 'the same fringe, the same length and worn the same way (hair tied up stays tied up).')
assert AVATAR_FINAL != AVATAR_H2

# The garment with the same model as the avatar (the try-on model enlarged the bust in one dress and slimmed the body in another; founder, 4 Dec 2026).
# Image 1 = the avatar, image 2 = the shop's product photo.
WEAR = ('Dress the woman in image 1 in the garment worn by the model in image 2: exactly that garment, with its exact print, colours, fabric, cut, neckline, '
        'sleeves and length; it replaces her grey dress. Keep the woman of image 1 exactly as she is: her face, head, hair, skin, her body shape and '
        'width at the bust, waist and hips, her pose with the arms slightly away from the body, bare feet, the plain cream backdrop, the framing and the '
        'light. The garment follows her body as it is: do not slim her, do not enlarge or reshape her bust. Take nothing else from image 2: not the '
        'model, her pose, her shoes or the background. One real photograph.')

# Final wording for the page: no jewellery from the product photo (one run copied the model's bracelets), and a variant for skirts and trousers.
_KEEP = ('Keep the woman of image 1 exactly as she is: her face, head, hair, skin, her body shape and width at the bust, waist and hips, her pose with '
         'the arms slightly away from the body, bare feet, the plain cream backdrop, the framing and the light. The garment follows her body as it is: '
         'do not slim her, do not enlarge or reshape her bust. Take nothing else from image 2: not the model, her pose, her jewellery, bag, shoes or the '
         'background. One real photograph.')
WEAR_DRESS = ('Dress the woman in image 1 in the dress worn by the model in image 2: exactly that dress, with its exact print, colours, fabric, cut, '
              'neckline, sleeves and length; it replaces her grey dress. ') + _KEEP
WEAR_BOTTOM = ('Dress the woman in image 1 in the %s worn by the model in image 2: exactly that garment, with its exact print, colours, fabric, cut and '
               'length, worn with a plain white fitted t-shirt tucked in; together they replace her grey dress. ') + _KEEP
