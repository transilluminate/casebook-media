# Ultrasound clips

[Back to the start](../README.md)

## Finding one

**Find a clip** goes through [The POCUS Atlas](https://www.thepocusatlas.com): about 1,430 ultrasound clips, CC BY-NC 4.0, so not for commercial use. Choose a part of the body or type some words (PLAX finds "parasternal long axis" too), and go through what's left with the arrow keys. **Mark up** puts one in your library.

The list comes from the Atlas's public site map, asked for once a week, and each clip is fetched when it's first looked at. Both are kept in `.cache/pocus-atlas`. A clip is titled by the part it's of, never by what's found; what the Atlas says is in the panel about it.

- **Check the contributor.** The Atlas runs captions and names together. Where they can't be told apart the box is left empty for you to fill in from its page.
- **Look for names and dates of birth.** Contributors promise there are none, but the Atlas says it doesn't check every clip.

## Trimming, following and moving

**Trim first.** One or two beats teach as much as ten, and there's far less to correct. **Trim** looks for what repeats and offers one beat, two, and so on, picked so the end runs into the beginning. It plays as you choose. Or drag the two ends along the bottom yourself. The picture beside it lays the first frame over the one that would come after the last: grey where they match, orange and blue where they don't. It changes which frames play, not the file, and can be undone at any time.

**Then set things by hand, or have them followed.** Any shape can move. **Playing**, beside a chosen one, says how:

| | |
| --- | --- |
| Where I put it | Stays put. Move it on another frame and it goes steadily from one to the other, and round again if the clip loops. What a box, an oval, a point or an arrow does to begin with |
| Follows in one piece | Goes along with what's under it, keeping its shape |
| Follows and bends | Each part of it goes along with what's under it. What an area or a line does to begin with. A box or an oval becomes an outline, with points |
| Stays still | The same place on every frame, whichever you move it on. What text does to begin with |

Following is good on thick, slow edges: a wall, an aorta. It loses anything thin, faint or quick, such as a valve leaflet. Put those where they should be, every frame or two.

For something round that changes size, such as an aorta, draw an oval, then drag its sides in or out on another frame or two. It stays an oval all the way. If it isn't round, choose **Follows and bends**, or **Points** and pull it into shape.

- The left and right arrow keys step through the frames. The last leads back to the first, so you can see how they join.
- Moving something sets it by hand on that frame, shown by a diamond under the strip. Up and down go from one diamond to the next. **Set on this frame** makes one without moving anything, or takes one away.
- A shape's number is put where it suits every frame that plays, so it stays still, or goes along gently if there's nowhere that does.
- A faint copy underneath shows where what you've chosen was on the frame before. The percentage at the top has a switch for it.

**If it's only there for part of the clip**, such as fluid that comes into view half way through a sweep, choose it, go to the first frame it's on, and press **From here** in the settings. Then go to the last and press **To here**. Or drag the two ends of its stretch along the bottom. **All** puts it back on every frame. Deleting a shape deletes it from the whole clip.

## Tracing

Pick **Trace** on a picture or clip, and drag a box round something. Its outline is added there and then, to adjust or undo. If it's the wrong thing, **Try another outline** goes round the others it thought of. It finds edges, not disease: it doesn't know what it has outlined, so check it against the picture. On a clip, the outline is followed through the frames.

- The first time, it asks to download a model (78 MB, or 62 MB for a computer without a suitable graphics chip) into `.cache/models`. It comes from one fixed version and is checked before it's kept. After that nothing is fetched, and pictures never leave the computer.
- The model is [SAM 2.1 tiny](https://github.com/facebookresearch/sam2) by Meta, Apache 2.0, [converted to ONNX by the ONNX community](https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX). It runs in the page with [ONNX Runtime Web](https://onnxruntime.ai) (MIT).
- The demo hasn't got it, since that's a single page with nothing to serve the model.

Everything else is as in [Drawing](drawing.md).
