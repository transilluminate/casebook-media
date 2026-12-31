# X-rays, CTs and other pictures

[Back to the start](../README.md)

## Bringing one in

**Add a picture** takes a link. Paste one and choose from its pictures; the credit, licence and interpretation are filled in from its page. The interpretation is also the picture's alt text, which Casebook gives learners before they answer, so check it doesn't name the diagnosis.

| Link to | What happens |
| --- | --- |
| A Radiopaedia case | Its copies are looked up on [NC Commons](https://nccommons.org), by the address each says it came from. Radiopaedia itself is never contacted, as it doesn't want automatic downloads |
| A case or picture on NC Commons, or a picture or category on Wikimedia Commons | Its pictures are listed |
| Anywhere else | Copy the picture and paste it, or drop a file. The address is kept for the credit |

A CT's stack is shown as a dozen slices from one end to the other: choose the nearest, then step to the one you want. There's no scrolling viewer, on purpose.

Not every Radiopaedia case has a copy. A picture whose licence isn't clear from its page, or isn't one below, is refused. Look for names and dates of birth on the picture before adding it.

## Naming the anatomy on an X-ray

Pick **Anatomy** and point at the picture. Whatever is under the pointer lights up with its name and how sure the model is of it; click to add it. Everything it found is already in the tree, in its place, but faint. Click a faint line and it turns solid where it is; delete it and it's faint again. **Add all** takes a whole group. Only the groups unfolded there can be pointed at: on a chest, unfold **Ribs** to pick ribs.

- To put some together, choose a group of your own first, then click them.

- The percentage is the model's average certainty inside the outline. The shading shows it spot by spot: solid where it's certain, fading where it isn't. **It isn't the chance of being right**: a model can be sure and wrong.
- **Confidence** hides anything below a level you choose.
- **Trace knows the names too.** Outline a bone and, if it's much the same as something the model is at least 85% sure of, it's labelled for you. To redraw the edge of an area that's there already, right-click it and choose **Trace what's in it**.

What was found is kept beside the item in `detected.json`, so it's there at once next time, without the model. It stays however the picture's cropped. If the graphics chip gives up part way, Casebook Media starts again without it.

It's for plain X-rays only, and says so when it isn't sure of anything. It names normal anatomy, not what's wrong with it. A break or metalwork can confuse it, and it can't tell left from right. Gaps right through a bone are left open. Bones that touch are sometimes left joined. It's built not to cut one bone in two, but check before anyone takes a gap for a fracture.

The model is [FleXray](https://github.com/VictorButoi/FleXray) by Victor Butoi and others (203 MB, downloaded once on request). **Its licence is CC BY-NC 4.0: not for commercial use.**

## Tracing

**Trace** works on pictures just as it does on clips: see [Tracing](ultrasound.md#tracing).

Everything else is as in [Drawing](drawing.md).
