# Casebook Media

**Label ECGs, ultrasound clips and X-rays for teaching.** Find one that's free to use, mark it up, and put it in a [Casebook](https://github.com/transilluminate/casebook) case.

![An ultrasound clip, playing. The liver, kidney, bowel and free fluid are outlined, and the outlines move with them.](docs/pictures/ultrasound.webp)

**[Try the demo](https://transilluminate.org/casebook-media/)** in your browser. It's for drawing on what's already there: finding, **Trace** and **Anatomy** need the full tool, which runs on your own computer.

For teaching, never for diagnosis.

## Start

    pnpm install
    pnpm start

Then open http://127.0.0.1:4748. It needs [Node](https://nodejs.org) 26 or later. **Trace** and **Anatomy** each ask to download a model the first time.

**What are you marking up?** [An ECG](#an-ecg) · [An ultrasound clip](#an-ultrasound-clip) · [An X-ray](#an-x-ray) · [A CT, or any other picture](#a-ct-or-any-other-picture)

## An ECG

![A 12-lead ECG with every beat marked in two leads, and a box where a P wave should be.](docs/pictures/ecg.webp)

1. **Find an ECG**: 21,799 to choose from, by rhythm, diagnosis or rate.
2. **Beat detection** marks every beat, and the time between them. Click a lead to take them all.
3. Box or point at anything else, and give it a label.

[More on ECGs](docs/ecg.md)

## An ultrasound clip

![A heart clip, stopped on its first frame. The left atrium is outlined, with arrows across the mitral valve and the outflow tract, and the clip's frames along the bottom.](docs/pictures/clip.webp)

1. **Find a clip**: about 1,430 from The POCUS Atlas. Try "PLAX".
2. **Trim** it to a beat or two. It finds where the clip repeats, so the loop is smooth.
3. **Trace**: drag a box round something. It draws the outline, which then follows from frame to frame.
4. For a valve, or anything else thin and quick, put the shape where it should be every frame or two.

[More on clips](docs/ultrasound.md)

## An X-ray

![An X-ray of a hand with the bones outlined in colour: phalanges, metacarpals, carpals, radius and ulna.](docs/pictures/xray.webp)

1. **Add a picture**: paste a link to one, or drop in a file.
2. **Anatomy** finds the bones and organs. Point at one to see its name, and click to add it.
3. It only knows normal anatomy. Mark what's wrong yourself.

[More on X-rays](docs/pictures.md#naming-the-anatomy-on-an-x-ray)

## A CT, or any other picture

![A CT of a head. The subdural, the midline shift and a ventricle are outlined, with a line down the falx.](docs/pictures/ct.webp)

1. **Add a picture**: paste a link to a Radiopaedia, NC Commons or Wikimedia Commons page. Its credit and licence are filled in for you.
2. Choose the CT slice you want.
3. **Trace** what matters, or draw round it.

[More on pictures](docs/pictures.md)

## Put it in a case

Press **Put in Casebook**, then paste the line it gives you into your case. [More on Casebook](docs/casebook.md)

## Before anyone sees it

- **Look for names and dates of birth.** **Redact** paints over them for good.
- **Have a clinician check the marks**, and put their name to them. Until then, they're drafts.
- **Check it doesn't give the answer away.** Learners get the title and interpretation before they answer.
- **Not for commercial use**, if it's from The POCUS Atlas or Radiopaedia, or you used Anatomy. **Commercial use allowed**, in the library, hides what isn't.

## More

- [Drawing](docs/drawing.md): shapes, groups, redacting, and the keyboard shortcuts
- [Letting an assistant do it](docs/assistant.md): Claude can find, trace and label while you watch
- [For developers](docs/developing.md): commands, the file format, and where things are

## Licence

The code is [MIT](LICENSE). **The pictures, clips and ECGs aren't**: each keeps its own licence, given in its `item.json` and on its page. Some are for non-commercial use only, and so are the `detected.json` files, which came from [FleXray](https://huggingface.co/VictorButoi/flexray).

<sub>Pictures: abdomen by Hjalti Már Björnsson and heart by Shahad Al Chalaby, both [The POCUS Atlas](https://www.thepocusatlas.com), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). ECG 14343 from [PTB-XL](https://physionet.org/content/ptb-xl/1.0.3/) (Wagner P, Strodthoff N, Bousseljot R, Samek W, Schaeffter T), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Hand by Mikael Häggström, [Wikimedia Commons](https://commons.wikimedia.org), [CC0](https://creativecommons.org/publicdomain/zero/1.0/). CT from a [Radiopaedia.org](https://radiopaedia.org) case, courtesy of Sadikun Nabi, [rID: 180386](https://radiopaedia.org/cases/180386), [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). Marks added to all.</sub>
