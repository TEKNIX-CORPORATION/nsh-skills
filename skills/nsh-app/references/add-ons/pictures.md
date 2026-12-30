# Pictures and video

People look at pictures first. Ask for each screen what there is to be seen of what it is about, and show that: the goods, the place, the person, the result. A clip shows what happens better than a sentence.

- **Take them from where they are:** the app's data, files the person gave, the product itself. Do not take any from the web without asking, and do not leave grey boxes with a name of a picture in them. Where there are none draw one, as an `.svg` file for `<Image>`, on a `Canvas` or with a `<Shader>`, in the colours of the theme, for the first screen, an empty screen or the head of a page, and say in one sentence what a real picture would be better.
- **The kit's `Media`** holds both. Its box has its shape before anything has loaded, so nothing jumps; it needs an `alt`, `""` where it only decorates; without the network it is a quiet surface. A clip is short, without sound and goes round; it stands still in the background, where `active` is false and for people who want less motion, who see its picture instead. Give it `active={…}` on tabs and in lists: only the one that is in view plays.
- **Sizes:** a picture has about twice the points it is shown at. A clip for the head of a screen is under 10 seconds and 3 MB, H.264, and goes along with the app unless it is content.
- **Text on a picture** lies on a surface or a gradient that makes it readable on each picture there may be, not on the one of today.
- **Not everywhere.** A form, a table of figures or a settings page is clearer without: "none, figures only" is a good entry in the column. So is a picture where the app has nothing to say yet: an empty screen.
