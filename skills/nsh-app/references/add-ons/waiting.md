# Waiting, failing, nothing there

- What comes from a `resource` is drawn with the kit's `DataState`: a skeleton in the shape of what is to come, a message with a retry, a word for an empty list, and the data. While it loads again the old data stays. Where it fills the rest of a screen give it `class="min-h-0 flex-1"`: a list scrolls in there, and so does a message that is higher than the window. Where you draw it yourself, read `loading()` and `error()` where it is shown (`load_without_states`).
- Trying again helps against a lost connection and not against a missing permission. Where the app can tell, draw `ErrorState` for what trying again cannot change, without `onRetry`, and say what does help.
- What is there at once gets no spinner.
- A button that starts something shows that it runs, and cannot be pressed a second time until it is done.
- An error says what did not work and what to do about it, in the language of the app. The text of an exception belongs in the log. How this and all other words sound is in `references/add-ons/words.md`.
