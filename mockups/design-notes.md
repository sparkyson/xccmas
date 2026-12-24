# Merry Memories — visual concept

Status: design proposal only. No application, photo indexing, or encryption has been implemented.

A Christmas photo-discovery game presented as a personal atlas. The map is the main surface; date and picture-detail filters sit on the left, and a selected photo opens on the right. Pine green, warm ivory, cranberry, and small gold accents give the interface a festive travel-journal feel.

## Proposed experience

- Zoom and pan a geographic map. Photo pins become individual memories as you zoom closer.
- Search by keywords, picture details, place, and the date the photo was taken.
- Select a pin to view the photo, date, location, and locally generated descriptions.
- Follow optional Christmas clues, such as finding a red scarf in the snow, and collect discovered memories.

The mockup uses fictional memories and generated sample photography. Brașov and the surrounding region illustrate the map concept; this is not a requirement for the actual photo collection. Map positions and counts are illustrative.

## Intended implementation, after design review

Analyze the user's photos locally on this Mac to produce a JSON index. Encrypt the index and let the browser experience unlock and search it. The model, indexing workflow, encryption approach, photo storage, and treatment of photos without GPS remain implementation decisions. The preview does not load or inspect any personal photos.

## Image-generation brief

Created with the built-in imagegen tool. Prompt direction: a high-fidelity desktop browser screenshot of “Merry Memories,” an elegant Christmas photo-discovery atlas. Use warm ivory, pine green, cranberry and antique gold; editorial serif headings and clean interface typography. Show a search header, left-side date and keyword filters with an optional Christmas quest, a large winter-styled geographic map around Brașov with photo pins and zoom controls, a bottom photo strip, and a right-side discovered-photo inspector featuring a snowy afternoon and a red scarf. Clearly mark the screen as a design preview using sample photos and mark local analysis as planned. No device frame, marketing hero, or code.
