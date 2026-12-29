/**
 * Whether each find's photo helps, as judged by a model that looked at it.
 *
 * WRITTEN BY scripts/check-find-photos.mjs. Do not edit by hand, with one
 * exception: to overrule a verdict, change its "use" and say why in "why".
 * The script keeps a verdict as long as the photo's address is the same.
 *
 *   use "list"   the photo shows the find and reads at thumbnail size
 *   use "detail" it helps, but only at full size: shown in the opened find
 *   use "none"   it is not the find, or does not help: the reader shows an icon
 */

export type FindPhotoUse = 'list' | 'detail' | 'none';

export interface FindPhotoVerdict {
  /** The photo that was looked at. A different address needs a new look. */
  photo: string;
  use: FindPhotoUse;
  match: 'the-find' | 'related' | 'not-it';
  /** What the photo actually shows. */
  shows: string;
  why: string;
}

export const FIND_PHOTOS: Readonly<Record<string, FindPhotoVerdict>> = {
  'ebla-tablets': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Calco_di_tavoletta_in_terracotta_da_Ebla_-_Museo_d%27Arte_Orientale_Roma.jpg/960px-Calco_di_tavoletta_in_terracotta_da_Ebla_-_Museo_d%27Arte_Orientale_Roma.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A squarish clay cuneiform tablet with seven columns of signs divided into small ruled cases, displayed on clear pegs against a black background.',
    why: 'The multi-column layout with ruled cases is consistent with the third-millennium tablets from the Ebla archive, though no label is visible to confirm it, and it lets a reader see clearly what such a tablet looks like.',
  },
  'lament-for-ur': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/01/Lament_for_ur_%28cropped%29.JPG/960px-Lament_for_ur_%28cropped%29.JPG',
    use: 'detail',
    match: 'the-find',
    shows:
      'A large, cracked and repaired clay tablet densely covered in cuneiform writing set out in three columns, displayed in a museum case.',
    why: 'It appears to be the multi-column cuneiform tablet of the Lament for Ur, matching the Louvre copy, though no label confirms it, and it lets a reader picture the lament as a real clay document, but the tiny script blurs into texture when small.',
  },
  'beni-hasan-tomb': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/37/Exterior_view_of_tombs_of_Khety_and_Barquet_III.JPG/960px-Exterior_view_of_tombs_of_Khety_and_Barquet_III.JPG',
    use: 'detail',
    match: 'related',
    shows:
      'A rocky desert cliff with several rectangular tomb doorways cut into it and a few visitors walking along the terrace in front, consistent with the Beni Hasan cemetery.',
    why: 'It shows the rock-cut tombs at the site where the painting is located, which helps a reader picture its setting, but the painting itself is not visible.',
  },
  'etemenanki-ziggurat': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/8/83/Etemenanki_drawing.gif',
    use: 'list',
    match: 'related',
    shows:
      'A coloured drawing of the front of a stepped, multi-level Mesopotamian temple-tower with a central staircase, two side stairways, and blue-topped towers around green doorways.',
    why: "It is a reconstruction drawing consistent with the Etemenanki ziggurat rather than a photo of the remains, and it lets a reader picture the stepped tower's original shape.",
  },
  'mari-letters': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4b/MariZiggurat.jpg/960px-MariZiggurat.jpg',
    use: 'detail',
    match: 'related',
    shows:
      'Eroded mudbrick walls and excavated rooms of an ancient ruin mound under a clear blue sky, consistent with the site of Mari at Tell Hariri.',
    why: 'It appears to show the excavated ruins of the city where the tablets were found, not the tablets themselves, so it helps a reader picture the setting, though the tan walls blur together when small.',
  },
  'code-of-hammurabi': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/P1050763_Louvre_code_Hammurabi_face_rwk.JPG/960px-P1050763_Louvre_code_Hammurabi_face_rwk.JPG',
    use: 'list',
    match: 'the-find',
    shows:
      'A tall black stone stele on museum display, with a carved relief of a standing king before a seated god at the top and dense cuneiform text covering the surface below.',
    why: "This is the Louvre stele of Hammurabi's laws itself, shown whole and clearly, so a reader can picture the monument, though the Laws of Eshnunna tablets are not shown.",
  },
  'gilgamesh-flood': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5b/British_Museum_Flood_Tablet_1.jpg/960px-British_Museum_Flood_Tablet_1.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A broken clay tablet covered in two columns of fine cuneiform writing, held by clear clips on a transparent museum mount.',
    why: 'It matches the well-known Flood Tablet (Gilgamesh Tablet XI) from Nineveh in the British Museum, and it clearly shows readers the actual object, whose jagged outline and cuneiform remain recognisable.',
  },
  'hittite-laws': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Hittite_Cuneiform_Tablet-_Legal_Deposition%28%3F%29.jpg/960px-Hittite_Cuneiform_Tablet-_Legal_Deposition%28%3F%29.jpg',
    use: 'list',
    match: 'related',
    shows:
      'A broken reddish-brown clay tablet fragment covered in lines of cuneiform writing, held by clips in a museum display case.',
    why: 'It is a cuneiform tablet fragment of the kind the Hittite laws were written on, but nothing visible confirms it is the law text itself; it still helps a reader picture such a tablet.',
  },
  'nuzi-tablets': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/Legal_dispute_over_land_-_Nuzi.jpg/960px-Legal_dispute_over_land_-_Nuzi.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A cracked, reddish-brown rectangular clay tablet covered in cuneiform writing, with seal impressions across its lower half, mounted on pegs in a museum display.',
    why: 'The sealed cuneiform tablet fits the look of a Nuzi legal contract, though no label in the photo confirms it, and it lets a reader picture what these documents were like.',
  },
  'amarna-letters': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d3/Five_Amarna_letters_on_display_at_the_British_Museum%2C_LondonA.jpg/960px-Five_Amarna_letters_on_display_at_the_British_Museum%2C_LondonA.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'Five small clay tablets covered in cuneiform writing, mounted on clear supports against a blue museum display board with number labels.',
    why: "The tablets' form, cuneiform script and museum display fit the Amarna letters held in the British Museum, and they let a reader see what these letters physically looked like.",
  },
  'ugaritic-poetry': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/P1180250_Louvre_Langue_ougaritique_Tablette_poeme_mythologique_AO16641_et_16642_rwk.jpg/960px-P1180250_Louvre_Langue_ougaritique_Tablette_poeme_mythologique_AO16641_et_16642_rwk.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'Two joined fragments of a tan clay tablet covered in columns of small cuneiform writing divided by vertical ruled lines, mounted on metal pins against a black background.',
    why: 'The multi-column alphabetic-looking cuneiform and the visible "RS" excavation mark fit a Ras Shamra literary tablet, so a reader sees what the poems were actually written on.',
  },
  'pi-ramesses-delta': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Kolossalstatue_Qantir.JPG/960px-Kolossalstatue_Qantir.JPG',
    use: 'list',
    match: 'the-find',
    shows:
      'The broken stone feet of a colossal Egyptian statue on an inscribed base, lying in a farmed field with loose rubble beside it.',
    why: 'It matches the known remains of a colossal statue of Ramesses II in the fields at Qantir, so it shows the site itself and how little of the capital survives above ground, though not the bricks or papyri.',
  },
  'tel-hazor': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Hatzor-HouseofPillars.jpg/960px-Hatzor-HouseofPillars.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'Rows of standing stone pillars inside low rubble walls, the remains of an Iron Age pillared building at an excavated site, with trees, a small blue sign and a valley and hills behind.',
    why: 'The pillared building is a well-known landmark of Tel Hazor, so it shows the place itself and helps a reader picture the ruins, though not the burned Canaanite palace or the six-chambered gate.',
  },
  'merneptah-stele': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/Merneptah_Steli_%28cropped%29.jpg/960px-Merneptah_Steli_%28cropped%29.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A tall, round-topped dark granite stele with a carved scene of Egyptian gods and a pharaoh at the top and many rows of hieroglyphs below, displayed in a museum.',
    why: 'The round-topped granite slab with its mirrored scene of the king before the gods and dense hieroglyphic lines is the Merneptah Stele itself, shown whole and clearly.',
  },
  'timna-copper-mines': {
    photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Timna_7.JPG/960px-Timna_7.JPG',
    use: 'list',
    match: 'related',
    shows:
      "A reddish sandstone cliff with tall natural columns, apparently Solomon's Pillars in the Timna Valley, rising above a flat desert floor under a blue sky.",
    why: 'It shows the cliffs at Timna where the shrine stood at the base, which helps a reader picture the setting, but the mines, shrine remains and serpent figurine are not visible.',
  },
  'mount-ebal-altar': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c0/IHM_%D7%9E%D7%96%D7%91%D7%97_%D7%94%D7%A8_%D7%A2%D7%99%D7%91%D7%9C.jpeg/960px-IHM_%D7%9E%D7%96%D7%91%D7%97_%D7%94%D7%A8_%D7%A2%D7%99%D7%91%D7%9C.jpeg',
    use: 'list',
    match: 'the-find',
    shows:
      'An aerial view of a rectangular structure of rough fieldstones with a central ramp and side courtyards on a dry, rocky hillside, with a small group of visitors standing nearby.',
    why: 'The photograph shows the Mount Ebal stone structure itself, with its unhewn stones, ramp and overall layout clearly visible and people giving a sense of scale.',
  },
  'egyptian-love-poetry': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3d/Dublin%2C_Chester_Beatty_Ms_Papyrus_45_BP_I_ff.13-14_Luke_11.50-12.12%3B_12.18-37%3B_12.42-13.1%3B_13.jpg/960px-Dublin%2C_Chester_Beatty_Ms_Papyrus_45_BP_I_ff.13-14_Luke_11.50-12.12%3B_12.18-37%3B_12.42-13.1%3B_13.jpg',
    use: 'none',
    match: 'not-it',
    shows:
      'A damaged papyrus sheet with several joined columns of small Greek handwriting, photographed against a black background.',
    why: 'The writing is Greek in book-page columns, apparently a Chester Beatty biblical papyrus, not the hieratic Egyptian love-song scroll, so it would mislead a reader.',
  },
  'enuma-elish': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c3/Chaos_Monster_and_Sun_God.png/960px-Chaos_Monster_and_Sun_God.png',
    use: 'list',
    match: 'related',
    shows:
      "A black-and-white engraving of an Assyrian relief in which a winged god holding thunderbolts chases a feathered, lion-headed monster with bird's talons.",
    why: "It is not the cuneiform tablets but a drawing of the Nimrud temple relief often linked to Marduk's fight with Tiamat, so it helps a reader picture the battle among gods, though the identification is debated.",
  },
  'ludlul-bel-nemeqi': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c2/Ludlul_bel_nemeqi_Ninive.jpg/960px-Ludlul_bel_nemeqi_Ninive.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A tall, reddish-brown clay tablet covered in dense lines of cuneiform, broken at the bottom with a rejoined fragment, mounted on a museum stand.',
    why: 'It is a cuneiform literary tablet consistent with a manuscript of the poem, though no visible label confirms the text, and it lets readers picture the clay copies in which the work survives.',
  },
  'ashkelon-philistine': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Ashkelon-8999.jpg/960px-Ashkelon-8999.jpg',
    use: 'none',
    match: 'related',
    shows:
      'Four broken sections of a ruined stone and masonry wall standing on a grassy rise with a worn dirt path leading up to them.',
    why: 'The ruins look like the much later medieval fortifications at Ashkelon, so they picture the site but not the Philistine pottery, hearths, wineries or destruction layer, and could mislead a reader about the period.',
  },
  'instruction-of-amenemope': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c1/Hieratic_Ostracon_with_the_beginning_of_%22The_Wisdom_of_Amenemope%22_MET_LC-26_3_165_EGDP027774.jpg/960px-Hieratic_Ostracon_with_the_beginning_of_%22The_Wisdom_of_Amenemope%22_MET_LC-26_3_165_EGDP027774.jpg',
    use: 'list',
    match: 'related',
    shows:
      'An irregular, cracked flake of pale limestone (an ostracon) with several short lines of Egyptian cursive script in red ink, photographed on a plain grey background.',
    why: 'It is an inscribed stone flake, not the British Museum papyrus, but it looks like an Egyptian scribal ostracon of the kind used to copy such texts, so it helps a reader picture the writing, though the photo alone cannot confirm that the text is Amenemope.',
  },
  'izbet-sartah': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/RoshHaAyinDec052022_08.jpg/960px-RoshHaAyinDec052022_08.jpg',
    use: 'none',
    match: 'not-it',
    shows:
      'An aerial view of a modern hillside town with red-roofed houses, trees and apartment blocks on the horizon.',
    why: 'It shows a modern residential town, not the inscribed sherd or the excavated Iron I village, so it tells the reader nothing about the find.',
  },
  'tel-shiloh': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Ancient_Shiloh_IMG_2924.JPG/960px-Ancient_Shiloh_IMG_2924.JPG',
    use: 'list',
    match: 'the-find',
    shows:
      'Excavated ancient stone walls and terraces climbing a rocky hillside, with bare trees and a small roofed lookout shelter at the top.',
    why: 'The exposed stone walls on a hill-country slope are consistent with the Tel Shiloh excavations, and they help a reader picture the site itself, though not the storerooms or jars specifically.',
  },
  'khirbet-qeiyafa': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/c/c5/Israel_outline_jerusalem.png',
    use: 'none',
    match: 'not-it',
    shows:
      'A modern locator map of Israel with an inset of the area around Beit Shemesh and Jerusalem beside the West Bank.',
    why: 'It is only a modern district map that shows neither the fortified site, its gates nor the ostracon, so it does not help a reader picture the find.',
  },
  'tell-es-safi-gath': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/32/Tel-Tsafit-206.jpg/960px-Tel-Tsafit-206.jpg',
    use: 'detail',
    match: 'the-find',
    shows:
      'A broad, low green hill with pale rock outcrops and a few trees on top, seen across a field of green grain under a cloudy sky.',
    why: "The hill's shape and white chalk exposures fit the mound of Tell es-Safi, the site of Gath itself, so it helps a reader picture the place, though the inscribed sherd and siege trench are not visible.",
  },
  'gezer-calendar': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/0/05/Gezer_calendar_close_up.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A small, broken limestone tablet incised with several lines of early Hebrew (paleo-Hebrew) letters, displayed on a clear stand against a tan background.',
    why: "The tablet's shape, script and vertical letters in the left margin match the Gezer calendar itself, and the clear close-up lets a reader see the object and its writing.",
  },
  'tel-megiddo': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bf/TEL_MEGIDO_AERIAL_C.JPG/960px-TEL_MEGIDO_AERIAL_C.JPG',
    use: 'list',
    match: 'the-find',
    shows:
      'An aerial view of the excavated mound of Tel Megiddo, with exposed stone wall foundations, palm trees, a large round pit and a road running past the far edge.',
    why: 'It shows the site itself from above, so a reader can see the fortified mound, its dense ruins and its position beside the valley road, and the ruin-covered mound fills the frame.',
  },
  'shoshenq-karnak': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/eb/Karnak_Tempel_19.jpg/960px-Karnak_Tempel_19.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A sandstone temple wall carved in sunk relief with a large striding figure of the god Amun in a tall double-plumed crown, surrounded by columns of hieroglyphs and rows of bound captives with name rings.',
    why: 'The large Amun figure, hieroglyphic columns and rows of captive name rings match the Shoshenq I relief at Karnak, and they let a reader see how the conquered towns were listed.',
  },
  'tel-dan-high-place': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c7/Tel_Dan_Canaanite_Gate_1.jpg/960px-Tel_Dan_Canaanite_Gate_1.jpg',
    use: 'none',
    match: 'not-it',
    shows:
      "The Middle Bronze Age mudbrick city gate at Tel Dan (often called Abraham's Gate), with rough stone steps leading up to a small framed doorway under a protective canopy.",
    why: "It is a different structure at the same site, a mudbrick gate centuries older than Jeroboam's sanctuary, so it would mislead a reader trying to picture the ashlar platform, staircase and altar.",
  },
  'kurkh-monolith': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/e/ef/Karkar.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A round-topped stone stele carved in relief with a standing Assyrian king in a fringed robe, raising one hand toward divine symbols, with cuneiform writing running across the figure and background.',
    why: 'The round-topped shape, the king facing divine symbols and the cuneiform across his body fit the Kurkh Monolith of Shalmaneser III, so the reader sees the very monument that names Ahab.',
  },
  'samaria-ivories': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/2016_WLM_-_OVEDC_-_Shomron_capital_of_the_Kingdom_of_Israel_067.jpg/960px-2016_WLM_-_OVEDC_-_Shomron_capital_of_the_Kingdom_of_Israel_067.jpg',
    use: 'detail',
    match: 'related',
    shows:
      'Ruined limestone block walls and tumbled stones on a dry, grassy hillside, with a small group of visitors standing under trees on the rise behind.',
    why: 'It appears to show the excavated palace ruins on the Samaria acropolis where the ivories were found, which helps picture the setting, but no carved ivories are visible.',
  },
  'mesha-stele': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7b/P1120870_Louvre_st%C3%A8le_de_M%C3%A9sha_AO5066_rwk.JPG/960px-P1120870_Louvre_st%C3%A8le_de_M%C3%A9sha_AO5066_rwk.JPG',
    use: 'list',
    match: 'the-find',
    shows:
      'A round-topped dark basalt stele covered in lines of ancient alphabetic script, pieced together from brownish original fragments set in smooth black restoration, standing on a base against a pale wall.',
    why: 'This is the Mesha Stele itself, recognizable by its rounded top, Moabite script and fragments joined with dark fill, and it clearly shows the reader the whole monument.',
  },
  'tel-dan-stele': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/40/JRSLM_300116_Tel_Dan_Stele_01.jpg/960px-JRSLM_300116_Tel_Dan_Stele_01.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'Joined fragments of a dark basalt stele carved with lines of early Aramaic script, mounted on a museum wall, with one word highlighted in white.',
    why: 'This is the Tel Dan Stele itself, clearly photographed with the "House of David" phrase highlighted, so a reader sees exactly what the find looks like.',
  },
  'black-obelisk-jehu': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/The_Black_Obelisk_of_Shalmaneser_III%2C_9th_century_BC%2C_from_Nimrud%2C_Iraq._The_British_Museum.jpg/960px-The_Black_Obelisk_of_Shalmaneser_III%2C_9th_century_BC%2C_from_Nimrud%2C_Iraq._The_British_Museum.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A tall dark stone obelisk with a stepped top, carved with five rows of relief panels of tribute bearers and animals and bands of cuneiform, standing in a museum gallery.',
    why: "This is the Black Obelisk of Shalmaneser III itself, and it clearly shows the monument's form and tribute reliefs, though the panel of Jehu bowing is not on the faces most visible here.",
  },
  'deir-alla-balaam': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/91/Deir_%27Alla_Inscription.png/960px-Deir_%27Alla_Inscription.png',
    use: 'list',
    match: 'related',
    shows:
      'A colour drawing of broken cream plaster fragments pieced together, with lines of black and red ink Aramaic-style script, a red border line, numbered lines and a scale bar.',
    why: 'It is a drawn reconstruction of the Deir Alla plaster text rather than a photograph of the fragments themselves, but it clearly shows the red and black ink writing and how the pieces fit together.',
  },
  'samaria-ostraca': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/3/39/Ostraca_House_samaria.jpg',
    use: 'detail',
    match: 'related',
    shows:
      'A black-and-white line drawing of five inscribed pottery sherds with ancient Hebrew writing, alongside charts comparing the letter forms.',
    why: 'It is a hand-drawn facsimile of the ostraca with a script chart rather than a photograph of the sherds, but it still lets a reader see their shape and writing, though the many small parts would blur at thumbnail size.',
  },
  'arad-sanctuary': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/8/8f/Tel_arad_fortress.JPG',
    use: 'list',
    match: 'the-find',
    shows:
      'An aerial view of the square stone-walled fortress ruins on the hill at Tel Arad, with the excavated remains of the older Canaanite city and its wall on the slope behind.',
    why: 'It shows the Arad citadel itself, where the temple and ostraca were found, and its clear walled outline on the desert hill helps a reader picture the border fort.',
  },
  'sargon-samaria': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/Sargon_II%2C_Iraq_Museum_in_Baghdad.jpg/960px-Sargon_II%2C_Iraq_Museum_in_Baghdad.jpg',
    use: 'list',
    match: 'related',
    shows:
      "A carved stone relief of a bearded Assyrian king in a tall conical crown, one hand raised and the other holding a stem of lotus buds or poppies, in the style of Sargon II's palace at Khorsabad.",
    why: 'It shows no annals text, but it appears to be a palace relief of Sargon II, the king whose inscriptions record the deportation from Samaria, so it gives the reader a face and setting for the find.',
  },
  'khirbet-el-qom': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/%D7%9B%D7%AA%D7%95%D7%91%D7%AA_%D7%A7%D7%91%D7%95%D7%A8%D7%94_%D7%9E%D7%97%D7%95%D7%A8%D7%91%D7%AA_%D7%90%D7%9C-%D7%9B%D7%95%D7%9D.jpg/960px-%D7%9B%D7%AA%D7%95%D7%91%D7%AA_%D7%A7%D7%91%D7%95%D7%A8%D7%94_%D7%9E%D7%97%D7%95%D7%A8%D7%91%D7%AA_%D7%90%D7%9C-%D7%9B%D7%95%D7%9D.jpg',
    use: 'list',
    match: 'related',
    shows:
      'A pale, irregularly broken stone slab mounted on a museum wall with metal clips, incised with a few lines of large Paleo-Hebrew letters.',
    why: 'It is a genuine-looking Paleo-Hebrew inscription of the right kind, but the incised hand and the denser Uriyahu text are not visible, so it may be another inscription of the same type or site; it still helps a reader picture such carved tomb writing.',
  },
  'tel-beersheba-altar': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/62/Tel_Be%27er_Sheva_Overview_2007041.JPG/960px-Tel_Be%27er_Sheva_Overview_2007041.JPG',
    use: 'detail',
    match: 'related',
    shows:
      'An elevated view over the excavated stone wall foundations, streets and rooms of an ancient town, apparently Tel Beersheba, with fields and a bridge behind.',
    why: 'It shows the site where the altar blocks were found, including what look like the storehouse rows, which gives useful context, but the horned altar itself is not visible.',
  },
  'hezekiah-bulla': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/5/59/LMLK%2C_Ezekiah_seals.jpg',
    use: 'list',
    match: 'related',
    shows:
      'Two clay seal impressions side by side on a white background, the left with a two-winged sun disk, ankh signs and Paleo-Hebrew letters, the right a broken one with a winged scarab beetle and a few letters.',
    why: 'These look like King Hezekiah bullae of the same type, but the pair includes a winged-scarab version and does not clearly show the Ophel-excavated piece itself, though the left one closely pictures its design and inscription.',
  },
  'lmlk-seals': {
    photo:
      'https://upload.wikimedia.org/wikipedia/commons/6/6c/Lmlk-seal_impression-h2d-gg22_2003-02-21.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A close-up of a stamped clay seal impression with a two-winged emblem in the center and paleo-Hebrew letters above and below it.',
    why: 'It shows an actual LMLK stamp impression with the winged symbol and ancient Hebrew letters clearly visible, so a reader can see exactly what was pressed into the jar handles.',
  },
  'siloam-inscription': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Siloam_Inscription_2.jpg/960px-Siloam_Inscription_2.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A pinkish-white stone slab, broken at the upper left and lying on a dark surface, is incised with several lines of Paleo-Hebrew script, matching the Siloam Inscription or a cast of it.',
    why: "The slab's shape and Paleo-Hebrew lines are those of the Siloam Inscription, which is named as part of this find, so a reader can see the text that records the tunnel crews meeting.",
  },
  'tel-lachish-ramp': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/93/Assyrian_siege-engine_attacking_the_city_wall_of_Lachish%2C_part_of_the_ascending_assaulting_wave._Detail_of_a_wall_relief_dating_back_to_the_reign_of_Sennacherib%2C_700-692_BCE._From_Nineveh%2C_Iraq%2C_currently_housed_in_the_British_Museum.jpg/960px-thumbnail.jpg',
    use: 'list',
    match: 'related',
    shows:
      "A close-up of a carved Assyrian stone wall relief showing a wheeled siege engine being pushed up a sloping ramp against a towered city wall, apparently from the Lachish reliefs of Sennacherib's palace at Nineveh.",
    why: 'It is not the ramp itself at Tel Lachish but an ancient Assyrian depiction of a siege ramp in use, which helps a reader picture how the ramp worked in the attack.',
  },
  'sennacherib-prism': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Sennacherib%27s_Prism_in_the_Israel_Museum_%282%29.JPG/960px-Sennacherib%27s_Prism_in_the_Israel_Museum_%282%29.JPG',
    use: 'list',
    match: 'the-find',
    shows:
      'A tall, hollow, six-sided clay prism covered in dense lines of cuneiform, cracked and repaired in places, standing on a museum display surface.',
    why: "The hexagonal cuneiform prism matches the described form of Sennacherib's annals, though the photo alone cannot confirm which copy or cast it is, and it lets a reader picture the object clearly.",
  },
  'esarhaddon-treaty': {
    photo:
      'https://upload.wikimedia.org/wikipedia/commons/c/c8/Treaty_of_Esarhaddon_with_Baal_of_Tyre_%28K_3500_%2B_K_4444_%2B_K_10235%29.png',
    use: 'none',
    match: 'related',
    shows:
      'A black-and-white hand-drawn copy of cuneiform text from a broken clay tablet labelled K. 3500, with the obverse and reverse drawn side by side.',
    why: "K. 3500 is a Nineveh tablet of Esarhaddon's treaty with Baal of Tyre, a close relative of the Succession Treaty rather than the treaty itself, and a scan of dense line-drawn signs gives a reader little sense of the actual object.",
  },
  'ekron-inscription': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/28/JRSLM_300116_Ekron_inscription.jpg/960px-JRSLM_300116_Ekron_inscription.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A rectangular limestone block with a broken lower edge, carved with five lines of ancient Semitic script between ruled lines, displayed on a museum mount.',
    why: 'The five-line limestone inscription with its ruled lines and broken bottom edge matches the Ekron dedication itself, and the clear photo lets a reader see the stone and its lettering.',
  },
  'ramat-rahel': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1b/RamatRachelFeb162022_02.jpg/960px-RamatRachelFeb162022_02.jpg',
    use: 'none',
    match: 'not-it',
    shows:
      'An aerial view of a modern hillside community with red-roofed houses, trees, a road and terraced orchard rows, with a city spread across the background.',
    why: 'It shows the modern kibbutz and its surroundings, with no palace ruins, balustrades, capitals or garden remains visible, so it does not help a reader picture the find.',
  },
  'mesad-hashavyahu': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/61/Mesad_Hashavyahu_Ostracon_in_Israel_Museum.jpg/960px-Mesad_Hashavyahu_Ostracon_in_Israel_Museum.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A broken pottery sherd, rejoined from several pieces and mounted on a museum wall, covered with about a dozen or more lines of faded ancient Hebrew ink writing.',
    why: 'The trapezoid-shaped, rejoined sherd with its many lines of ink script matches the Mesad Hashavyahu ostracon, and seeing it shows readers that the plea was written on a piece of broken pottery.',
  },
  'nebuchadnezzar-chronicle': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/The_cuneiform_inscription_highlights_the_conquest_of_Jerusalem_and_the_surrender_of_Jehoiakim%2C_king_of_Judah%2C_in_597_BCE._From_Babylon%2C_Iraq.jpg/960px-The_cuneiform_inscription_highlights_the_conquest_of_Jerusalem_and_the_surrender_of_Jehoiakim%2C_king_of_Judah%2C_in_597_BCE._From_Babylon%2C_Iraq.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A reddish-brown, cracked clay tablet with a broken top edge, covered in rows of cuneiform and divided by horizontal ruled lines, held by clear pegs in a museum display.',
    why: "The tablet's shape, cracks, ruled sections and museum mounting fit the Nebuchadnezzar Chronicle (BM 21946), though no label is visible to confirm it, and it lets a reader see the actual kind of object the record was written on.",
  },
  'ketef-hinnom': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Kettef_Hinnom_scrolls1.jpg/960px-Kettef_Hinnom_scrolls1.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'Two unrolled, dark, creased strips of ancient metal, one larger and one smaller, mounted on clear backings in a museum display.',
    why: 'The two crinkled metal strips match the unrolled Ketef Hinnom silver amulets on museum display, so a reader can see their form, condition and relative size.',
  },
  'nebo-sarsekim-tablet': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/90/The_chief_eunuch%2C_Nabu-sharussu-ukin_%28Nebuchadnezzar_II%27s_right-hand_man%29%2C_%22rab_sha-reshi%22%2C_donated_gold_to_the_god_Marduk_temple_at_Babylon._His_name_and_title_occur_as_Nebo-Sarsekim%2C%22rab-saris%22%2C_in_Hebrew_in_the_Book_of_Jeremiah.jpg/960px-thumbnail.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A small, reddish-brown rectangular clay tablet covered in lines of cuneiform, held by clear pins on a pale green museum display surface.',
    why: 'The small, wide clay tablet with a few lines of cuneiform in a museum mount fits the Nebo-Sarsekim receipt in the British Museum, though no label is visible to confirm it, and it lets a reader see how small and plain the object is.',
  },
  'babylonian-chronicles': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/Jehoiachin_Ration_Tablet.JPG/960px-Jehoiachin_Ration_Tablet.JPG',
    use: 'list',
    match: 'the-find',
    shows:
      "A broken brown clay cuneiform tablet on a clear stand in a museum case, beside a German label describing oil rations for Ja'u-kinu, king of the land of Judah, and his five sons.",
    why: 'The museum label identifies this as the ration tablet naming Jehoiachin and his sons, and the photo clearly shows the actual object, whose rough clay shape and rows of writing stand out when cropped.',
  },
  'lachish-letters': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Steen_met_inscriptie_in_het_Lahish_schrift%2C_Bestanddeelnr_255-6141.jpg/960px-Steen_met_inscriptie_in_het_Lahish_schrift%2C_Bestanddeelnr_255-6141.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A black-and-white photograph of a single broken pottery sherd with several lines of faded ancient Hebrew script written in ink across its upper half.',
    why: 'The inked paleo-Hebrew writing on a potsherd is consistent with one of the Lachish ostraca, and it lets a reader see what a letter written on broken pottery looked like.',
  },
  'ishtar-gate-babylon': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1f/Berl%C3%ADn%2C_Museo_de_P%C3%A9rgamo_05.jpg/960px-Berl%C3%ADn%2C_Museo_de_P%C3%A9rgamo_05.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'The reconstructed Ishtar Gate in a museum hall, with blue glazed bricks, rows of bulls and dragons in relief, and a crenellated central archway.',
    why: "It shows the Ishtar Gate itself as reconstructed in the Pergamon Museum, letting a reader picture the splendour of Nebuchadnezzar's Babylon.",
  },
  'al-yahudu-tablets': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/Al-Yahudu_Tablets3_%28cropped%29.jpg/960px-Al-Yahudu_Tablets3_%28cropped%29.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A small clay tablet covered in rows of cuneiform writing, mounted in a museum display above a label reading "Al-Yahudu" in English and Hebrew.',
    why: 'The museum label identifies the cuneiform tablet as one from Al-Yahudu, and the clear close view lets a reader see what these contracts look like.',
  },
  'nabonidus-cylinder': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Cylinder_of_Nabonidus_from_the_temple_of_Shamash_at_Larsa%2C_Mesopotamia..JPG/960px-Cylinder_of_Nabonidus_from_the_temple_of_Shamash_at_Larsa%2C_Mesopotamia..JPG',
    use: 'list',
    match: 'the-find',
    shows:
      'A barrel-shaped clay cylinder covered in columns of cuneiform writing, resting on supports in a museum display case.',
    why: "The object's form, columned cuneiform and museum setting fit a Nabonidus foundation cylinder, though no label is visible to confirm which one, and it lets a reader see exactly what such a cylinder looks like.",
  },
  'cyrus-cylinder': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e5/Cyrus_Cylinder_front.jpg/960px-Cyrus_Cylinder_front.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A barrel-shaped baked-clay cylinder covered in lines of cuneiform, with a broken patch at the upper right, resting on a clear museum stand.',
    why: 'The barrel shape, dense cuneiform lines and distinctive damage match the Cyrus Cylinder itself, and the clear close view lets a reader see exactly what the object looks like.',
  },
  'behistun-inscription': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4b/%DA%A9%D8%AA%DB%8C%D8%A8%D9%87_%D8%AF%D8%A7%D8%B1%DB%8C%D9%88%D8%B4_%28_%D8%A8%DB%8C%D8%B3%D8%AA%D9%88%D9%86%28.jpg/960px-%DA%A9%D8%AA%DB%8C%D8%A8%D9%87_%D8%AF%D8%A7%D8%B1%DB%8C%D9%88%D8%B4_%28_%D8%A8%DB%8C%D8%B3%D8%AA%D9%88%D9%86%28.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A carved cliff relief of a large king facing a line of bound captives beneath a winged figure, surrounded by panels of cuneiform text, with scaffolding in front.',
    why: 'It is the Behistun relief itself, with Darius, the captive rebel kings and the inscription panels clearly visible on the cliff.',
  },
  'persepolis-fortification': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/7/74/Persepolis_tablet.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A single brown clay tablet covered in rows of cuneiform wedges, with one rounded end and a chipped corner, lying on a pale surface.',
    why: "The tablet's shape, with one rounded end and one flattened end, and its cuneiform rows fit the Persepolis Fortification tablets, though no label confirms it, and it lets a reader picture what these clay records looked like.",
  },
  'susa-palace': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Susa_map.jpg/960px-Susa_map.jpg',
    use: 'none',
    match: 'not-it',
    shows:
      "A colored, German-labeled site plan of ancient Susa marking the Apadana, the Palace of Darius, the Acropolis, the royal city and the artisans' quarter, with a 400 m scale bar.",
    why: 'It is a schematic map of the Susa site rather than a photograph of the palace, its remains or its decoration, so a reader would not picture the find from it.',
  },
  'elephantine-papyri': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7f/Papyrus_narrating_the_story_of_the_wise_chancellor_Ahiqar._Aramaic_script._5th_century_BCE._From_Elephantine%2C_Egypt._Neues_Museum.jpg/960px-Papyrus_narrating_the_story_of_the_wise_chancellor_Ahiqar._Aramaic_script._5th_century_BCE._From_Elephantine%2C_Egypt._Neues_Museum.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A damaged brown papyrus sheet with gaps and torn edges, written in lines of dark Aramaic script and mounted on a pale backing in a frame.',
    why: 'It appears to be one of the Aramaic papyri from Elephantine, though the exact letter cannot be confirmed from the photo, and it lets a reader see the torn papyrus and ink script these letters were written in.',
  },
  'yehud-coinage': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/8/88/YehudReverse.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A close-up, sepia-toned photograph of one face of a small, slightly irregular ancient coin with a lily flower design, its central petal upright and two side petals curving outward.',
    why: 'The lily is a characteristic design of Yehud silver coins and the small irregular flan fits the type, so it lets a reader picture the find, though no YHD inscription is clearly visible on this face.',
  },
  'famine-stela': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/eb/Sehel-steleFamine.jpg/960px-Sehel-steleFamine.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A large granite boulder in a rocky desert landscape, split by a horizontal crack and carved with columns of hieroglyphs beneath a small panel of standing figures.',
    why: 'This is the Famine Stela itself on Sehel Island, recognizable by its cracked boulder, hieroglyphic columns and scene of figures above, and it shows clearly how the inscription sits in the rock.',
  },
  'great-isaiah-scroll': {
    photo:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/3/31/Great_Isaiah_Scroll.jpg/960px-Great_Isaiah_Scroll.jpg',
    use: 'detail',
    match: 'the-find',
    shows:
      'A long, tan parchment scroll with many columns of Hebrew writing, unrolled and displayed as three horizontal strips on a dark background.',
    why: 'It shows the full unrolled Great Isaiah Scroll itself, which conveys its length, columns and condition, though the writing is too tiny to read at thumbnail size.',
  },
  '4qdeut-q': {
    photo: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Qumran.jpeg/960px-Qumran.jpeg',
    use: 'list',
    match: 'related',
    shows:
      'A pale, layered marl cliff at Qumran with dark cave openings cut into it, above a dry ravine with rocky desert hills behind.',
    why: "It shows the Qumran cliff of Cave 4, where the scroll was found, rather than the scroll itself, so it helps a reader picture the find's setting but not its writing.",
  },
  'pesher-habakkuk': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/0/0b/Habakkuk_Pesher.png',
    use: 'list',
    match: 'the-find',
    shows:
      'Two adjoining pieces of a brown, damaged parchment scroll with columns of Hebrew square script, ruled lines and holes, mounted on a woven cloth backing.',
    why: 'The Hebrew columns, with wording such as "pishro" and the damaged lower edge, fit the opening columns of Pesher Habakkuk, so the reader sees the scroll itself.',
  },
  'nahal-hever-minor-prophets': {
    photo: 'https://upload.wikimedia.org/wikipedia/commons/1/12/Lxx_Minorprophets.gif',
    use: 'list',
    match: 'the-find',
    shows:
      'A torn, brown parchment fragment with lines of Greek writing from Habakkuk 2, with a black arrow added to point out the Divine Name written in Paleo-Hebrew letters.',
    why: 'It shows a piece of the Greek Minor Prophets scroll itself, and the arrow points to the very feature the description mentions, the Paleo-Hebrew Divine Name within the Greek text.',
  },
  '11qps-a-psalms': {
    photo:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Psalms_Scroll_%28cropped%29.jpg/960px-Psalms_Scroll_%28cropped%29.jpg',
    use: 'detail',
    match: 'the-find',
    shows:
      'A long, unrolled brown parchment scroll with several columns of Hebrew writing and a darkened, decayed lower edge.',
    why: 'The wide multi-column scroll with its ragged, rotted bottom edge matches the Great Psalms Scroll and lets a reader picture its length and condition, though the writing is too small to read in a thumbnail.',
  },
  'en-gedi-scroll': {
    photo:
      'https://upload.wikimedia.org/wikipedia/commons/b/b2/Ein_Gedi_Scroll_Fragment_2-Shai_Halevi-IAA.jpg',
    use: 'list',
    match: 'the-find',
    shows:
      'A charred, blackened rolled scroll fragment lying on a white background with a few crumbs broken off beside it.',
    why: 'It shows the burnt, rolled-up scroll itself, making clear why it could not be opened by hand and had to be unwrapped digitally.',
  },
};
