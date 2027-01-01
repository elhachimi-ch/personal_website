# Chouaib El Hachimi - Researcher Portfolio

A modern, responsive researcher portfolio website built with React and Tailwind CSS. This is a static site ready to be hosted on GitHub Pages.

## Features

- **Responsive Design**: Works seamlessly on desktop, tablet, and mobile devices
- **Fixed Sidebar Navigation**: Easy navigation with collapsible menu on mobile
- **Day/Night Theme Toggle**: Switch between light and dark modes
- **Multiple Sections**:
  - Homepage with hero section and highlights
  - About Me
  - News & Updates
  - Publications with action links (DOI, Publisher, PDF), citations, and BibTeX downloads
  - Projects & Grants with role badges (PI, Co-PI, Member)
  - Awards & Achievements with topic, ranking window and certificate buttons
  - People & Collaborators

## Hosting on GitHub Pages

### Step 1: Create a GitHub Repository

1. Go to [GitHub](https://github.com) and create a new repository named `username.github.io` (replace `username` with your GitHub username)
2. Or create any repository and enable GitHub Pages in settings

### Step 2: Upload the Files

Option A - Using Git:
```bash
git clone https://github.com/username/username.github.io.git
cd username.github.io
# Copy all files from this folder into the repository
git add .
git commit -m "Initial commit: Researcher portfolio"
git push origin main
```

Option B - Direct Upload:
1. Go to your repository on GitHub
2. Click "Add file" → "Upload files"
3. Drag and drop all files from this folder
4. Commit the changes

### Step 3: Enable GitHub Pages (if needed)

1. Go to repository Settings
2. Scroll to "GitHub Pages" section
3. Select "main" branch as the source
4. Your site will be available at `https://username.github.io`

## File Structure

```
├── index.html           # Main HTML file (serves all routes)
├── 404.html            # Custom 404 page (enables client-side routing)
├── assets/             # CSS and JavaScript bundles
│   ├── index-*.css     # Compiled Tailwind CSS
│   └── index-*.js      # React application bundle
└── README.md           # This file
```

## Customization

To customize the content, you'll need to rebuild the site. The source code is available in the main project repository.

The site loads its Candara font files from `assets/media/fonts/candara/`.

### Updating Content

Edit `assets/data/publications.bib` to update publications. Each card's Cite button displays a citation and downloads the original BibTeX entry.
Use Export beside the Publications heading to select papers, download them as BibTeX, or copy formatted citations. Duplicate keys are made unique in bulk BibTeX downloads.

Edit `assets/data/news.json` to update recent news. Add an optional `link_media` URL to an entry to show its Media button.

Edit `assets/data/teaching.json` to update courses. Each entry has a `title`, image path, optional `description` and `course_link`, and a `sessions` array of `date` and `place` entries for the teaching history. Remove or replace the example course and session with your own details.

Edit `assets/data/acheavements_awards.json` to update awards and achievements; cards appear in file order. Only `title` is required. The other fields are `type`, `issuer`, `topic`, `issued`, `description`, `window` (`start` and `end` years of the ranking calculation; use `null` for `start` when there is none, which shows as "Through 2025") and `buttons`, a list of `label` and `url` pairs that open in a new tab. A `url` can be a web link or a file such as a PDF in `assets/media/certificates/`.

Edit `assets/data/audios.csv` to update the background music. Each row has a `name`, `genre`, YouTube `link`, and optional `start_time` and `end_time` in seconds. The optional `skip` column lists parts of the track to jump over, as `from-to` in seconds with `;` between several parts, for example `95-101;240-246.5`. A row whose `skip` value cannot be read is left out, with a warning in the browser console.

### Adan at prayer times

With `adan: true` in `setting.yaml`, the adan has priority over everything else. When a prayer time enters at the visitor's location, background music stops at once, the adan plays once and a hadith or proverb shows in a modal that stays until Dismiss is pressed. Dismissing it does not stop the adan. Music resumes `adan_pause_after_minutes` (3 by default) after the adan ends. A page opened within 10 minutes after a prayer time starts with the adan instead of the music. Once the modal is dismissed, the floating audio button stops the adan early.

- Adan tracks are the rows of `assets/data/audios.csv` with genre `adan`. Rows with genre `adan_sobh` are used for Sobh.
- Hadiths and proverbs come from `assets/data/wisdom.json`, a list of entries with `type`, `text`, `translation` and `source`. Only `text` is required.
- With `wisdom_hourly: true` in `setting.yaml`, the same modal also opens at the start of every hour on the visitor's clock with a random entry, titled with the hour instead of a prayer, and stays until Dismiss is pressed. It leaves the music playing and works with `adan: false` too. A prayer being announced at that moment keeps the modal. Open the site with `?wisdom=test` to preview it.
- With `wisdom_hourly_ping: true`, a short ping rings when the hourly wisdom shows, over the music. The ping is made in the browser, so there is no audio file to add. A browser that blocks sound until the visitor has clicked or typed on the page rings it at that first click instead, as long as the wisdom is still showing: in a `?wisdom=test` preview, click on the modal itself (its text, not Dismiss or the page behind it) to hear it.
- `adan_method` in `setting.yaml` sets the Sobh and Isha calculation: `mwl`, `morocco`, `egypt`, `isna` or `karachi`.
- The times are computed in the browser by `assets/prayer-times.js` and always shown on the visitor's own clock. The visitor's city is found from their IP address (no permission prompt). When that lookup fails, or places the visitor in a time zone other than the one their device is set to (VPN, proxy), the reference city of the device's time zone is used instead, from `assets/data/timezone_cities.json` (generated from the IANA time zone database).
- The adan modal names the city the times are for ("Times for Shanghai") with a "Change city" control: it lists the cities that share the visitor's clock (Hong Kong, Singapore, ... for a PC on China time), and the browser remembers the choice (`localStorage`) for as long as the device stays in that time zone. This is the way to get the right times behind a VPN.
- The adan starts at once wherever the browser allows sound. A browser that blocks sound until the visitor has clicked, tapped or typed on the page stays silent (no music either) and starts the adan at that first click, up to 10 minutes after the prayer time.
- Open the site with `?adan=test` to preview it with the prayer that entered last, or `?adan=sobh` (`dhuhr`, `asr`, `maghrib`, `isha`) for a given prayer.

### Frame fuse

With `frame_fuse: true` in `setting.yaml`, the braid frame around the page burns like the fuse of a bomb. It is whole when a prayer time enters at the visitor's location and is used up when the next one enters, so its speed follows the wait between the two prayers: fast between Maghrib and Isha, slow through the night. It burns the way the braid runs, from the top left corner: down the left side, along the bottom, up the right side and back along the top. The burnt part stays as ash, and the fuse goes off and starts again whole at each prayer time.

- Hovering the burning point (or focusing it with the keyboard, or tapping it on a phone) shows the next prayer, the time left until it, counting down, and the time and city it is computed for.
- It uses the same location and `adan_method` as the adan, and works with `adan: false` too.
- Open the site with `?fuse=test` to preview it: the whole frame burns in a minute, again and again.

Edit the following files in the source project:
- `client/src/pages/Home.tsx` - Homepage content
- `client/src/pages/About.tsx` - About page
- `client/src/pages/Publications.tsx` - Publications
- `client/src/pages/ProjectsAndGrants.tsx` - Projects & Grants
- `client/src/pages/Awards.tsx` - Honors and Awards
- `client/src/pages/People.tsx` - Collaborators
- `client/src/pages/News.tsx` - News updates
- `client/src/components/Sidebar.tsx` - Navigation and profile

### Rebuilding

After making changes:
```bash
pnpm install
pnpm build
# Copy contents of dist/public to your GitHub Pages repository
```

## Browser Support

- Chrome/Edge (latest)
- Firefox (latest)
- Safari (latest)
- Mobile browsers

## Performance

- Optimized bundle size (~170KB gzipped)
- Fast page loads with client-side routing
- No server required

## License

MIT License - Feel free to use this template for your own portfolio.

## Support

For issues or questions about the portfolio, please refer to the source project documentation.
