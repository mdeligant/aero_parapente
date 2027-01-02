// © 2026 Michael DELIGANT. PolyForm Noncommercial License 1.0.0, see LICENSE.md.
// French texts of the interface, loaded by index.html. Key: the exact English text of the code.
// {0}, {1}... are the inserted values, numbered in the order of the English text.
// A missing translation does no harm (the English text is shown); tests/languages.test.mjs lists them.
const TRANSLATION = {
  '{0} m above ground': 'à {0} m du sol',
  'at {0} m altitude': 'à {0} m d’altitude',
  'No alert': 'Pas d’alerte',
  Caution: 'Vigilance',
  'Likely danger': 'Danger probable',
  'High danger': 'Danger fort',
  '0.6 m/s per m/s': '0,6 m/s par m/s',
  calm: 'calme',
  light: 'légère',
  moderate: 'modérée',
  strong: 'forte',
  'very strong': 'très forte',
  'Computing the wind for this direction': 'Calcul du vent pour cette direction',
  'Computing the wind for this profile': 'Calcul du vent pour ce profil',
  'The full computation failed: the preview stays on screen.':
    'Le calcul complet a échoué : l’aperçu reste affiché.',
  'The breeze computation failed in this browser.': 'Le calcul des brises a échoué dans ce navigateur.',
  'Computing sun and breezes…': 'Calcul du soleil et des brises…',
  none: 'aucune',
  'valley {0} {1}': 'vallée {0} {1}',
  'lake {0}': 'lac {0}',
  'Wind given by a weather station: it already measures the breeze. These settings only affect the “Sun and breezes” tabs.':
    'Vent donné par une balise : elle mesure déjà la brise. Ces réglages ne jouent que sur les onglets « Soleil et brises ».',
  'Looking for a lake on the land-cover map…': 'Recherche d’un lac sur la carte des terrains…',
  'No land-cover map: the lake breeze cannot be placed.':
    'Carte des terrains indisponible : la brise de lac ne peut pas être placée.',
  'The lake breeze blows from the water towards every shore. Strength at the shore.':
    'La brise de lac part de l’eau vers toutes les rives. Force au bord du lac.',
  'No lake larger than 0.3 km² in the area: no lake breeze.':
    'Pas de lac de plus de 0,3 km² dans la zone : pas de brise de lac.',
  'No land-cover map here: the ground is assumed to be the same everywhere.':
    'Carte des terrains indisponible ici : le sol est supposé le même partout.',
  'Loading the land-cover map…': 'Chargement de la carte des terrains…',
  'Breezes are included, for {0} on {1}. Thermals are not.':
    'Les brises sont comptées : celles de {0}, le {1}. Thermiques non compris.',
  'Sun {0}° high, {1} W/m² on flat ground. ': 'Soleil à {0}° de hauteur, {1} W/m² à plat. ',
  'The sun is down. ': 'Soleil couché. ',
  'Top of thermals around {0} m altitude.{1}': 'Plafond des thermiques vers {0} m d’altitude.{1}',
  ' Strong wind for these thermals: expect broken, leaning lift.':
    ' Vent fort pour ces thermiques : attendez-vous à des ascendances hachées et couchées.',
  'The convective layer is still too thin for thermals.':
    'Couche convective encore trop mince pour des thermiques.',
  'The sun is too low to heat flat ground. Only slopes still in the sun and slow-release ground (woods, buildings) give off some heat: strength probably overestimated.':
    'Le soleil est trop bas pour chauffer un sol plat. Seuls les pentes encore éclairées et les terrains lents (bois, bâti) donnent un reste de chaleur : force sans doute surestimée.',
  'No thermals: the ground cools the air and the breeze flows down the slopes.':
    'Pas de thermique : le sol refroidit l’air et la brise descend les pentes.',
  unknown: 'inconnu',
  '{0}% around the point': '{0} % autour du point',
  'land cover': 'type de terrain',
  'heat given to the air': 'chaleur donnée à l’air',
  'sun reaching the ground': 'soleil reçu au sol',
  'compared with the area average': 'par rapport à la moyenne de la zone',
  weak: 'faible',
  'air in a thermal': 'air dans un thermique',
  'breeze only': 'brise seule',
  'breeze only, from {0}': 'brise seule, de {0}',
  'vertical air from breezes': 'air vertical dû aux brises',
  'no thermals': 'aucun',
  'top of thermals (altitude)': 'plafond (altitude)',
  yes: 'oui',
  no: 'non',
  'convergence near the ground': 'confluence près du sol',
  '{0}% of the area': '{0} % de la zone',
  '{0}% of the sun heats the air{1}': '{0} % du soleil chauffe l’air{1}',
  ', with a delay': ', avec retard',
  'Loading the forecast…': 'Chargement de la prévision…',
  'This model does not cover the area.': 'Ce modèle ne couvre pas la zone.',
  'Open-Meteo is refusing requests for now (quota reached). Try again later.':
    'Open-Meteo refuse les demandes pour l’instant (quota atteint). Réessayez plus tard.',
  'The forecast could not be downloaded.': 'La prévision n’a pas pu être téléchargée.',
  'You can draw the profile yourself: “Profile drawn by hand”.':
    'Vous pouvez dessiner le profil vous-même : « Profil à la main ».',
  'Profile kept from the previous area: check the ground altitude.':
    'Profil gardé de la zone précédente : vérifiez l’altitude du sol.',
  ' to ': ' à ',
  'Gust at 10 m': 'Rafale à 10 m',
  Gust: 'Rafale',
  'Preview. Full computation for this wind: {0}. ': 'Aperçu. Calcul complet pour ce vent : {0}. ',
  '{0} forecast for {1}, at the centre of the area.': 'Prévision {0} pour {1}, au centre de la zone.',
  'You have changed it: the whole profile is multiplied by {0} and turned by {1}°.':
    'Vous l’avez modifiée : tout le profil est multiplié par {0} et tourné de {1}°.',
  'Height, m': 'Hauteur, m',
  From: 'Vient de',
  'Delete this point': 'Supprimer ce point',
  'highest terrain': 'plus haut relief',
  'Wind by height, away from the terrain: {0} km/h at 10 m, {1} at 100 m, {2} at 300 m':
    'Vent selon la hauteur, loin du relief : {0} km/h à 10 m, {1} à 100 m, {2} à 300 m',
  'Drag the points: right for more wind, up for higher. Heights in metres above the reference ground, speeds in km/h.':
    'Tirez les points : à droite pour plus de vent, en haut pour plus haut. Hauteurs en mètres au-dessus du sol de référence, vitesses en km/h.',
  'Forecast wind by height above the model ground, in km/h.':
    'Vent prévu selon la hauteur au-dessus du sol du modèle, en km/h.',
  'Away from the terrain: {0} km/h at 10 m, {1} at 50 m, {2} at 100 m, {3} above 300 m. {4}':
    'Loin du relief : {0} km/h à 10 m, {1} à 50 m, {2} à 100 m, {3} au-delà de 300 m. {4}',
  'The shape is assumed: the station only sets the strength.':
    'La forme est supposée : la balise ne fixe que la force.',
  'The terrain then adds its own speed-up and shelter.':
    'Le relief ajoute ensuite ses accélérations et ses abris.',
  'Manual settings': 'Réglage manuel',
  'Typical conditions': 'Conditions types',
  'My conditions': 'Mes conditions',
  'This browser refuses to save: the condition will be lost when you close the page.':
    'Ce navigateur refuse l’enregistrement : la condition disparaîtra à la fermeture de la page.',
  '40 conditions at most: delete one first.': '40 conditions au maximum : supprimez-en une.',
  '“{0}” is saved in this browser.': '« {0} » est enregistrée dans ce navigateur.',
  '“{0}” is deleted.': '« {0} » est supprimée.',
  'In the lee of {0} m terrain': 'Sous le vent d’un relief de {0} m',
  'Behind a cliff edge': 'Derrière une arête de falaise',
  'Venturi: the valley narrows': 'Venturi : la vallée se resserre',
  'Wind too strong, sped up by the terrain': 'Vent trop fort, accéléré par le relief',
  'Wind too strong': 'Vent trop fort',
  'Breeze rotor, {0} m terrain': 'Rouleaux de la brise, relief de {0} m',
  'Strong sink': 'Air fortement descendant',
  'all directions': 'toutes les directions',
  'Sheltering terrain': 'Relief protecteur',
  '{0} m high upwind': '{0} m de haut en amont',
  'massif upwind': 'massif en amont',
  'Wind on the nearby ridge: 20 km/h at most': 'Vent sur la crête proche : 20 km/h au plus',
  'about {0} km/h': 'environ {0} km/h',
  'Wind over the massif: 50 km/h at most': 'Vent sur le massif : 50 km/h au plus',
  'about {0} km/h aloft': 'environ {0} km/h en altitude',
  'Unstable air': 'Air instable',
  'set to stable': 'réglé sur stable',
  'set to medium': 'réglé sur moyen',
  'set to unstable': 'réglé sur instable',
  'Well-established convection': 'Convection bien installée',
  'tick breezes to compute it': 'cochez les brises pour la calculer',
  '{0} m/s thermals': 'thermiques de {0} m/s',
  'At least 80 m above ground': 'Au moins 80 m de hauteur',
  '{0} m above the ground': '{0} m du sol',
  'Low layer cut off from the synoptic wind': 'Couche basse isolée du vent météo',
  'about {0}% of it remains': 'il en reste environ {0} %',
  'Facing the wind, you go backwards at hands-up speed.': 'Face au vent, vous reculez bras hauts.',
  'Facing the wind, you have about {0} km/h left at hands-up speed.':
    'Face au vent, il vous reste environ {0} km/h bras hauts.',
  'compared with the ridge-height wind': 'par rapport au vent des crêtes',
  'compared with open ground': 'par rapport au terrain dégagé',
  '{0} at the chosen point: {1}': '{0} au point choisi : {1}',
  '{0} at the chosen point: venturi, gusts estimated at {1} km/h in the narrows, against {2} at the entrance. {3}':
    '{0} au point choisi : venturi, vent estimé à {1} km/h en rafale dans le resserrement, contre {2} à l’entrée. {3}',
  'air sinking at {0} m/s in gusts.': 'air descendant à {0} m/s en rafale.',
  'behind a cliff edge': 'derrière une arête de falaise',
  'breeze rotor': 'rouleaux de la brise',
  'in the lee': 'sous le vent',
  ' of {0} m terrain, {1} downwind': ' d’un relief de {0} m, à {1} en aval',
  'Also, {0}': 'De plus, {0}',
  'Risky wind directions at the chosen point': 'Directions de vent à risque au point choisi',
  'with gusts of {0} km/h': 'avec des rafales à {0} km/h',
  'with no synoptic wind': 'sans vent météo',
  ' and the breeze as set': ' et la brise réglée',
  '{0} from the breeze alone, whatever the wind. ': '{0} avec la brise seule, quel que soit le vent. ',
  'Valley narrows: about {0} m wide near the floor, wind estimated {1} times stronger than at the entrance. {2} ':
    'Resserrement de vallée : environ {0} m de large près du fond, vent estimé {1} fois plus fort qu’à l’entrée. {2} ',
  'Winds to avoid: {0}. ': 'Vents à éviter : {0}. ',
  'No direction with likely danger. ': 'Aucune direction en danger probable. ',
  'Caution: {0}.': 'Vigilance : {0}.',
  'more than 800': 'plus de 800',
  'about {0}': 'environ {0}',
  'With these settings, no disturbance found above this point.':
    'Avec ces réglages, aucune perturbation détectée au-dessus de ce point.',
  '{0} reported here: rule it out, whatever the conditions below.':
    '{0} signalé ici : à exclure, quelles que soient les conditions ci-dessous.',
  'At least one essential condition is missing.': 'Au moins une condition indispensable manque.',
  '{0} conditions are missing.': '{0} conditions manquent.',
  'One condition is missing.': 'Une condition manque.',
  'Nothing rules it out, but some points still need checking.':
    'Rien d’éliminatoire, mais des points restent à vérifier.',
  'Nothing rules it out with these settings.': 'Rien d’éliminatoire d’après les réglages.',
  ' (essential)': ' (indispensable)',
  'Computing…': 'Calcul en cours…',
  'strongest estimated gust': 'vent estimé au plus fort, en rafale',
  'compared with the entrance': 'par rapport à l’entrée',
  'going backwards': 'vous reculez',
  'into wind, hands up': 'face au vent, bras hauts',
  'left into wind, hands up': 'reste face au vent, bras hauts',
  'disturbed height above ground': 'hauteur perturbée, sol',
  'turbulence in gusts': 'agitation en rafale',
  'sinking air': 'air descendant',
  'rotor size': 'taille des rouleaux',
  extent: 'étendue',
  'No zone of likely danger at this height with these settings. Watch any yellow areas all the same.':
    'Aucune zone de danger probable à cette hauteur avec ces réglages. Les secteurs jaunes éventuels restent à surveiller.',
  'Scanning 16 wind directions': 'Balayage des 16 directions de vent',
  'Computing the breeze…': 'Calcul de la brise en cours…',
  'Searching…': 'Recherche en cours…',
  '{0} breeze': 'Brise {0}',
  '{0} with the wind as set': '{0} avec le vent réglé',
  '50 m above ground': 'à 50 m du sol',
  'vertical air, keeps you up': 'air vertical, tient en l’air',
  'vertical air, helps but not enough': 'air vertical, aide sans tenir',
  'breeze at the point': 'brise au point',
  'height difference': 'dénivelé',
  'average slope': 'pente moyenne',
  'No slope is soarable with the breeze alone at this time. Set the valley wind if you know it.':
    'Aucun versant ne porte avec la seule brise à cette heure. Réglez la brise de vallée si vous la connaissez.',
  '{0} wind': 'Vent {0}',
  'works from {0}': 'porte de {0}',
  ', {0}: wake of terrain upwind': ', {0} : sillage d’un relief en amont',
  'average slope, foot to ridge': 'pente moyenne, pied à crête',
  'efficiency, minimum wind {0} km/h': 'rendement, vent mini {0} km/h',
  '{0}, {1} m wide face': '{0}, face de {1} m',
  'wind as set plus breeze': 'vent réglé et brise',
  'with the wind as set': 'au vent réglé',
  'score out of 100': 'note sur 100',
  'No slope passes these filters. Lower the minimum height difference, slope or efficiency, or choose another area.':
    'Aucun versant ne passe ces filtres. Baissez le dénivelé, la pente ou le rendement mini, ou choisissez une autre zone.',
  '{0} {1} degrees': '{0} {1} degrés',
  ' with a {0} km/h wind': ' avec un vent de {0} km/h',
  ', with no synoptic wind': ', sans vent météo',
  ', breezes included': ', brises comprises',
  '; breezes will be added once computed': ' ; les brises s’ajouteront à la fin de leur calcul',
  'Wind speed at this height, terrain included. Hatching: above {0} km/h, roughly hands-up speed. You go backwards there. Colours follow the scale set above: red alone is not a sign of danger, nor blue a sign of calm.':
    'Vitesse du vent à cette hauteur, relief compris. Hachures : plus de {0} km/h, ordre de grandeur de la vitesse bras hauts. On y recule. Les couleurs suivent l’échelle réglée ci-dessus : le rouge n’est pas à lui seul un signe de danger, ni le bleu un signe de calme.',
  'Colour: intensity (standard deviation of vertical speed). Circles: diameter of the dominant eddies, to map scale, in the coloured areas, the same as in 3D. The background turbulence, about {0} m/s everywhere with this wind, is not coloured.':
    'Couleur : intensité (écart type de la vitesse verticale). Cercles : diamètre des tourbillons dominants, à l’échelle de la carte, dans les zones coloriées, les mêmes qu’en 3D. L’agitation de fond, environ {0} m/s partout avec ce vent, n’est pas coloriée.',
  'Vertical jolt when the wind goes from {0} to {1} km/h: jump in lift plus turbulence in the gust. Hatching: local gusts exceed {2} km/h.':
    'Secousse verticale quand le vent passe de {0} à {1} km/h : saut d’ascendance plus turbulence en rafale. Hachures : le vent local en rafale dépasse {2} km/h.',
  '{0} slopes kept in this area.': '{0} versants retenus sur cette zone.',
  ' In blue: those soarable with the breeze alone.': ' En bleu : ceux qui portent avec la seule brise.',
  'Risk of turbulence, strong sink or wind too strong{0} {1}, for gusts of {2} km/h{3}. Purple dashes: narrowing valley, where the wind speeds up. No colour does not mean safe.':
    'Risque de turbulence, de forte descendance ou de vent trop fort{0} {1}, pour des rafales à {2} km/h{3}. Tirets violets : resserrement de vallée, où le vent accélère. Sans couleur ne veut pas dire sûr.',
  ', breeze included,': ', brise comprise,',
  ' (breeze not included yet)': ' (brise pas encore comptée)',
  ' and a wind shifting by ±20°': ' et un vent qui tourne de ±20°',
  'Land cover seen by IGN on aerial photos (CoSIA, 2021-2023). The bar shows how much of the sun each type turns into warm air, with the moisture and crops as set.':
    'Types de terrain vus par l’IGN sur photo aérienne (CoSIA, 2021-2023). La barre indique quelle part du soleil chaque type transforme en air chaud, avec l’humidité et les cultures réglées.',
  'The IGN land-cover map is not available here.': 'La carte des terrains de l’IGN n’est pas disponible ici.',
  'Loading the IGN land-cover map…': 'Chargement de la carte des terrains de l’IGN…',
  'Sunshine reaching the ground at this time, terrain shadows included.':
    'Rayonnement reçu par le sol à cette heure, ombres du relief comprises.',
  'Average air speed in the core of a well-formed thermal, stronger where breezes converge. Take off about 1.1 m/s for your vario. Triangles: most likely triggers. Red ones: in the lee with the wind as set, so rough and dangerous thermals.':
    'Vitesse moyenne de l’air au cœur d’un thermique bien formé, renforcée là où les brises convergent. Retirez environ 1,1 m/s pour le vario. Triangles : départs les plus probables. Rouges : sous le vent avec le vent réglé, donc thermiques violents et dangereux.',
  'Speed 15 m above ground, {0}. Purple dots: convergence with the synoptic wind as set.':
    'Vitesse à 15 m du sol, {0}. Pointillés violets : confluences avec le vent météo réglé.',
  'breeze and synoptic wind together': 'brise et vent météo ensemble',
  'Air lifted (red) or pushed down (blue) by breezes {0}. Purple dots: lines where breeze and synoptic wind meet near the ground.':
    'Air soulevé (rouge) ou rabattu (bleu) par les brises {0}. Pointillés violets : lignes où brise et vent météo se font face près du sol.',
  Height: 'Hauteur',
  Altitude: 'Altitude',
  Aloft: 'En altitude',
  Mean: 'Moyen',
  '{0} {1}, gusts {2} km/h': '{0} {1}, rafales {2} km/h',
  'Wind forecast around {0} m, the altitude of the high ridges nearby.':
    'Vent prévu vers {0} m, l’altitude des hautes crêtes alentour.',
  ', aloft': ', en altitude',
  ', at ground level; {0} km/h near {1} m': ', au sol ; {0} km/h vers {1} m',
  'No synoptic wind': 'Sans vent météo',
  'Terrain taken into account up to {0} km around the area ({1} nested grids).':
    'Relief pris en compte jusqu’à {0} km autour de la zone ({1} grilles emboîtées).',
  'No surrounding terrain: results are less reliable near the edges.':
    'Relief alentour indisponible : résultats moins sûrs près des bords.',
  ' Part of the terrain is abroad, outside IGN data: it is extrapolated, so be wary on that side.':
    ' Une partie du relief est à l’étranger, hors données IGN : il est extrapolé, méfiez-vous de ce côté.',
  'At the point: {0} at {1} m, wing at {2} m': 'Au point : {0} à {1} m, aile à {2} m',
  ground: 'sol',
  '. Profile wind at this altitude: {0}': '. Vent du profil à cette altitude : {0}',
  'vertical air, {0} of it from breezes': 'air vertical, dont {0} de brise',
  'vertical air': 'air vertical',
  'expected vario': 'vario attendu',
  'local wind, ×{0}': 'vent local, ×{0}',
  'local wind': 'vent local',
  'in gusts': 'en rafale',
  'turbulence: ': 'turbulence ',
  'terrain rotor': 'rouleaux de relief',
  'size, ground friction': 'taille, frottement du sol',
  'With no synoptic wind, this slice has nothing to show: it does not simulate breezes.':
    'Sans vent météo, cette coupe n’a rien à montrer : elle ne simule pas les brises.',
  '{0} m AGL, {1} m': '{0} m sol, {1} m',
  '{0} km/h on average': '{0} km/h en moyenne',
  '{0} m/s on average': '{0} m/s en moyenne',
  '{0} wind →': 'vent de {0} →',
  'Wind along the slice, from 0 (light) to {0} km/h (dark). Orange: air flowing backwards, the sign of a rotor.':
    'Vent dans l’axe de la coupe, de 0 (clair) à {0} km/h (foncé). Orange : l’air revient en arrière, signe d’un rouleau.',
  ' Contours in km/h; thick line: {0} km/h, roughly hands-up speed.':
    ' Contours en km/h ; trait épais : {0} km/h, ordre de grandeur de la vitesse bras hauts.',
  ' ×: compared with the ridge-height wind you entered.':
    ' × : par rapport au vent des crêtes que vous avez entré.',
  ' ×: compared with the wind over open ground, at the same height above ground.':
    ' × : par rapport au vent en terrain dégagé, à la même hauteur sol.',
  ' In the mountains, the map often gives more wind at the summit than the slice.':
    ' En montagne, la carte donne souvent plus de vent au sommet que la coupe.',
  'Red: rising air, blue: sinking air (scale ±4 m/s).':
    'Rouge : l’air monte, bleu : il descend (échelle ±4 m/s).',
  ' Contours in m/s, at the moment shown; thick line: +1.1 m/s, enough to stay up; dashes: sinking air. Behind terrain, a red area is a rotor, not lift to use.':
    ' Contours en m/s, à l’instant affiché ; trait épais : +1,1 m/s, de quoi tenir en l’air ; tirets : air qui descend. Derrière un relief, une zone rouge est un rouleau, pas une ascendance à exploiter.',
  'Standard deviation of vertical speed since the start of the measurement, 0 to 2 m/s. Behind an isolated hill, the slice shows far too little of it. Purple line edged in white: edge of the turbulent areas of the map and the 3D view. Rely on them.':
    'Écart type de la vitesse verticale depuis le début de la mesure, 0 à 2 m/s. Derrière un relief isolé, la coupe en montre beaucoup trop peu. Trait violet bordé de blanc : limite des zones agitées de la carte et de la vue 3D. Fiez-vous à elles.',
  ' {0} km slice, heights exaggerated {1} times. {2}Simulated time: {3} min {4} s.':
    ' {0} km de coupe, hauteurs exagérées {1} fois. {2}Temps simulé : {3} min {4} s.',
  'Settling… ': 'Mise en régime… ',
  'Horizontal wind at the chosen point: {0} km/h': 'Vent horizontal au point choisi : {0} km/h',
  'Horizontal wind at the chosen point': 'Vent horizontal au point choisi',
  'Vertical air at the chosen point: {0} m/s': 'Air vertical au point choisi : {0} m/s',
  'Vertical air at the chosen point': 'Air vertical au point choisi',
  '4 min ago': 'il y a 4 min',
  'Wind blown in at the edge: {0} km/h': 'Vent soufflé à l’entrée : {0} km/h',
  'Wind blown in at the edge': 'Vent soufflé à l’entrée',
  'Steady wind': 'Vent constant',
  'With gusts': 'Avec rafales',
  'at the chosen point, from {0} to {1} km/h': 'au point choisi, de {0} à {1} km/h',
  'to be measured': 'à mesurer',
  'at the chosen point, from {0} to {1} m/s': 'au point choisi, de {0} à {1} m/s',
  'mean and standard deviation at the chosen point, after 2 simulated minutes':
    'moyenne et écart type au point choisi, après 2 min simulées',
  Pause: 'Pause',
  Start: 'Lancer',
  'Computing the flow over the terrain': 'Calcul de l’écoulement sur le relief',
  'Not enough memory: computing again with a {0} m grid.':
    'Mémoire insuffisante : le calcul reprend avec une maille de {0} m.',
  'The computation failed, probably for lack of memory. Choose a coarser grid.':
    'Le calcul a échoué, sans doute par manque de mémoire. Choisissez une maille plus large.',
  'Area {0} N, {1} E': 'Zone {0} N, {1} E',
  'The interactive map could not load. Check your internet connection.':
    'La carte interactive n’a pas pu se charger. Vérifiez la connexion internet.',
  'Zoom in': 'Zoomer',
  'Zoom out': 'Dézoomer',
  '© IGN Géoplateforme': '© IGN Géoplateforme',
  'Centre {0} N, {1} E. {2} km across.': 'Centre {0} N, {1} E. {2} km de côté.',
  ' (recommended)': ' (conseillée)',
  ', too much memory for this device': ', trop de mémoire pour cet appareil',
  ', the finest on this device': ', la plus fine sur cet appareil',
  ', finer and slower': ', plus fine et plus lente',
  ', faster': ', plus rapide',
  ' For a computer only: it needs about {0} GB of free memory.':
    ' À réserver à un ordinateur : il faut environ {0} Go de mémoire libre.',
  ' Mostly useful near a cliff and near the ground; elsewhere, the result hardly changes.':
    ' Utile surtout près d’une falaise et près du sol ; ailleurs, le résultat change peu.',
  'The IGN map is not responding. Check your internet connection, then move the map to try again.':
    'La carte IGN ne répond pas. Vérifiez la connexion internet, puis déplacez la carte pour réessayer.',
  'Search for a town, or zoom in until the frame sits on the terrain.':
    'Cherchez une commune, ou zoomez jusqu’à voir le cadre se poser sur le relief.',
  'The frame is larger than the map: zoom out or choose a smaller area.':
    'Le cadre dépasse la carte : dézoomez ou réduisez la zone.',
  'Loading the IGN map…': 'Chargement de la carte IGN…',
  'The terrain will be downloaded from IGN when you start.':
    'Le relief sera téléchargé à l’IGN au lancement.',
  'IGN cannot be reached from here: the map covers 6.6 km around Baulme-la-Roche. For all of France, open the HTML file in your browser.':
    'L’IGN n’est pas joignable d’ici : la carte couvre 6,6 km autour de Baulme-la-Roche. Pour toute la France, ouvrez le fichier HTML dans votre navigateur.',
  'The frame is outside the available region. Move it closer to Baulme-la-Roche or choose a smaller area.':
    'Le cadre sort de la région disponible. Rapprochez-le de Baulme-la-Roche ou réduisez la zone.',
  'Downloading and assembling the IGN terrain: {0}%': 'Téléchargement et assemblage du relief IGN : {0} %',
  'No complete IGN terrain for this area.': 'Pas de relief IGN complet sur cette zone.',
  'IGN refused the request ({0}). Try again in a moment.':
    'L’IGN a refusé la requête ({0}). Réessayez dans un instant.',
  'The IGN terrain could not be downloaded. Check your connection and start again.':
    'Le relief IGN n’a pas pu être téléchargé. Vérifiez la connexion puis relancez.',
  'This place is outside the available region. Open the HTML file in your browser to reach it.':
    'Ce lieu est hors de la région disponible. Ouvrez le fichier HTML dans votre navigateur pour y accéder.',
  'Coordinates not recognised. Example: 47.3478, 4.7969':
    'Coordonnées non reconnues. Exemple : 47.3478, 4.7969',
  'No place found.': 'Aucun lieu trouvé.',
  'Searching for a place needs access to IGN. Move the map by hand, or enter coordinates.':
    'La recherche de lieu a besoin d’un accès à l’IGN. Déplacez la carte à la main, ou saisissez des coordonnées.',
  'Shared text not recognised: it must contain at least “lat=” and “lon=”, or a wind.':
    'Partage non reconnu : il doit contenir au moins « lat= » et « lon= », ou un vent.',
  'Shared wind applied. Now choose an area.': 'Vent du partage appliqué. Choisissez maintenant une zone.',
  'Loading the shared site': 'Chargement du site partagé',
  'The shared site has no complete IGN terrain.': 'Le site partagé n’a pas de relief IGN complet.',
  'This site cannot be loaded inside Claude, where IGN is not reachable. Open the HTML file in your browser and paste the shared text there.':
    'Ce site ne peut pas être chargé dans Claude, où l’IGN n’est pas accessible. Ouvrez le fichier HTML dans votre navigateur et collez-y le partage.',
  'The terrain of the shared site could not be downloaded. Check your connection and try again.':
    'Le relief du site partagé n’a pas pu être téléchargé. Vérifiez la connexion puis recommencez.',
  '{0}, {1} wind {2} km/h, gusts {3} km/h': '{0}, vent de {1} {2} km/h, rafales {3} km/h',
  '{0} (tool in development, not validated)\n{1}#{2}': '{0} (outil en développement, non validé)\n{1}#{2}',
  'Send this text: the link opens the tool on this site, with this wind, point and view.':
    'Envoyez ce texte : le lien ouvre l’outil sur ce site, avec ce vent, ce point et cette vue.',
  'Send this text to another pilot: they paste it as is into their copy of the tool, under “Share”.':
    'Envoyez ce texte à un autre pilote : il le colle tel quel dans sa copie de l’outil, sous « Partager ».',
  'View on screen:': 'Vue affichée :',
  Copied: 'Copié',
  'Selected: copy with Ctrl+C': 'Sélectionné : copiez avec Ctrl+C',
  Copy: 'Copier',
  'Back to the map': 'Revenir à la carte',
  'View in 3D': 'Voir en 3D',
  'This browser cannot display 3D.': 'Ce navigateur ne sait pas afficher la 3D.',
  'The 3D display stopped, probably for lack of memory. Reload the page to restart it.':
    'L’affichage 3D s’est arrêté, sans doute par manque de mémoire. Rechargez la page pour le relancer.',
  'The 3D computation failed in this browser.': 'Le calcul 3D a échoué dans ce navigateur.',
  all: 'tout',
  'from {0} to {1} m above ground ({2} to {3} m altitude)': 'de {0} à {1} m du sol ({2} à {3} m d’altitude)',
  'Above the chosen point, the air rises enough to keep you up {0}. At best {1} m/s, {2} m above ground.':
    'Au-dessus du point choisi, l’air monte assez pour tenir {0}. Au mieux {1} m/s, à {2} m du sol.',
  'Above the chosen point, the air does not rise enough to keep you up.':
    'Au-dessus du point choisi, l’air ne monte pas assez pour tenir.',
  'from {0} to {1} m above ground': 'de {0} à {1} m du sol',
  'Over the whole area, you stay up to at least {0} m altitude, the limit of the computation.':
    'Sur toute la zone, ça tient au moins jusqu’à {0} m d’altitude, limite du calcul.',
  'Over the whole area, you stay up to {0} m altitude.':
    'Sur toute la zone, ça tient jusqu’à {0} m d’altitude.',
  'Nowhere in the area does the air rise enough to keep you up.':
    'Nulle part sur la zone l’air ne monte assez pour tenir.',
  'Above the chosen point, the air is turbulent {0}. At most {1} m/s, {2} m above ground, with eddies of about {3} m.':
    'Au-dessus du point choisi, l’air est agité {0}. Au plus {1} m/s, à {2} m du sol, avec des tourbillons d’environ {3} m.',
  'Above the chosen point, no marked turbulence in the mean wind.':
    'Au-dessus du point choisi, pas d’agitation marquée au vent moyen.',
  'Over the whole area, turbulent air reaches {0} m altitude.':
    'Sur toute la zone, l’air agité monte jusqu’à {0} m d’altitude.',
  'No area of marked turbulence in the mean wind.': 'Aucune zone d’agitation marquée au vent moyen.',
  '{0} from {1} to {2} m above ground ({3} to {4} m altitude)':
    '{0} de {1} à {2} m du sol ({3} à {4} m d’altitude)',
  'Above the chosen point: {0}.': 'Au-dessus du point choisi : {0}.',
  'Above the chosen point: nothing detected with these settings.':
    'Au-dessus du point choisi : rien de détecté avec ces réglages.',
  'Over the whole area, likely danger reaches {0} m altitude.':
    'Sur toute la zone, le danger probable monte jusqu’à {0} m d’altitude.',
  'No likely danger detected in the area.': 'Aucun danger probable détecté sur la zone.',
  wind: 'vent',
  'Recompute this view, {0} m grid': 'Recalculer cette vue, maille {0} m',
  'Downloading the IGN terrain': 'Téléchargement du relief IGN',
  'The detailed terrain could not be downloaded. Try again in a moment.':
    'Le relief détaillé n’a pas pu être téléchargé. Réessayez dans un instant.',
  'This page must be served by a website or a local server; double-clicking the file does not work: see the README.':
    'La page doit être servie par un site web ou un serveur local, elle ne fonctionne pas par double-clic : voir le README.',
  'The computation engine could not load. Reload the page.':
    'Le moteur de calcul n’a pas pu être chargé. Rechargez la page.',
  'wind estimated at {0} km/h in gusts, {1} {2}. {3}': 'vent estimé à {0} km/h en rafale, {1} {2}. {3}',
  '{0}{1}, {2} m/s turbulence in gusts.': '{0}{1}, agitation de {2} m/s en rafale.',
  'At the chosen point, {0}{1}': 'Au point choisi, {0}{1}',
  'With these settings, the air is disturbed up to {0} m above the ground.':
    'Avec ces réglages, l’air est perturbé jusqu’à {0} m au-dessus du sol.',
  'Vertical air speed{0}{1}. Dark line: +1.1 m/s, roughly the minimum sink rate of a paraglider. Inside it, you stay up.':
    'Vitesse verticale de l’air{0}{1}. Trait sombre : +1,1 m/s, soit à peu près le taux de chute mini d’un parapente. À l’intérieur, ça tient.',
  'Colour: efficiency of the slope in its best wind direction. Arrows: that ideal wind. {0}':
    'Couleur : rendement du versant dans sa meilleure direction de vent. Flèches : ce vent idéal. {0}',
  '{0} wind ({1}°), {2} km/h, gusts {3} km/h{4}': 'Vent de {0} ({1}°), {2} km/h, rafales {3} km/h{4}',
  '{0} m grid. {1}{2}': 'Maille {0} m. {1}{2}',
  '{0} × {1} points. Computation: about {2} s on this device, plus download time.{3}{4}':
    '{0} × {1} points. Calcul : environ {2} s sur cet appareil, téléchargement en plus.{3}{4}',
  'Warning: danger in the same place, {0}.': 'Attention : danger au même endroit, {0}.',
  'Short grass, lawn': 'Prairie rase, pelouse',
  'Crops or meadow': 'Culture ou pré',
  'Ploughed field': 'Terre labourée',
  Vineyard: 'Vigne',
  Scrub: 'Broussaille',
  'Broadleaf trees': 'Feuillus',
  Conifers: 'Conifères',
  'Bare ground, rock': 'Sol nu, roche',
  'Track, gravel': 'Chemin, gravier',
  'Road, paved ground': 'Route, sol bétonné',
  Building: 'Bâtiment',
  Water: 'Eau',
  'Snow, ice': 'Neige, glace',
  'Spring, unstable air': 'Printemps, air instable',
  'Behind a cold front': 'Traîne derrière un front',
  'Summer, settled weather': 'Été, beau temps établi',
  'Summer, hot and stable': 'Été, chaud et stable',
  'No wind, breezes only': 'Sans vent, brises seules',
  'High cloud ahead of a front': 'Voile avant un front',
  'Calm summer evening': 'Soirée d’été calme',
  'Autumn high pressure': 'Automne anticyclonique',
  'Winter, ridge-soaring wind': 'Hiver, vent dynamique',
  'Sheltered point: the wind shown is probably too low. At three Alpine sites, a reference computation gives on average 2 to 4 times more wind in such zones. Do not conclude that the air is calm here.':
    'Point abrité : le vent affiché est sans doute trop faible. Sur trois sites alpins, un calcul de référence donne en moyenne 2 à 4 fois plus de vent dans ces zones. N’en concluez pas que l’air y est calme.',
  '{0} m altitude': '{0} m d’altitude',
  'breezes not included': 'brises non comptées',
  'This tab is always computed {0} m above ground.': 'Cet onglet est toujours calculé à {0} m du sol.',
  'This tab does not depend on the height.': 'Cet onglet ne dépend pas de la hauteur.',
  'The map follows the terrain, {0} m above it everywhere. At the point: {1} m altitude.':
    'La carte suit le relief, à {0} m du sol partout. Au point : {1} m d’altitude.',
  'The map is a horizontal slice at {0} m. {1} Uncoloured where the terrain is higher.':
    'La carte est une tranche horizontale à {0} m d’altitude. {1} Sans couleur là où le relief est plus haut.',
  'At the point: {0} m above ground.': 'Au point : {0} m du sol.',
  'The point is below ground at this altitude: its values are given 5 m above ground.':
    'À cette altitude, le point est sous terre : ses valeurs sont données à 5 m du sol.',
};
