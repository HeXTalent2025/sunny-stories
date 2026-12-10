// The one illustration style for everything Sunny Stories draws: post reels, the ad reels and the illustrated stories.
// Change it here and every new picture follows.
export const STYLE = 'soft watercolour and gouache children\'s picture-book illustration, gentle warm light, colours true to the real place, textured paper grain, painterly, whimsical but geographically accurate to the real place, vertical composition, no text, no letters, no words, no signs, no logos, no watermark';
export const STYLE_PREFIX = "Children's picture-book illustration, soft watercolour and gouache, painterly, not a photograph.";
/** What the illustrator is told: style first (it only reads so much), then the scene, then the style again. */
export const styled = (scene) => `${STYLE_PREFIX} ${scene.slice(0, 900)}. ${STYLE}`;
// Botanical names the illustrator gets wrong (scribbly gums drawn as birches) → what they look like.
export const plainPlants = (p) => String(p)
  .replace(/scribbly[- ]gums?|blue gums?|spotted gums?|ironbarks?|stringybarks?|blackbutts?|bloodwoods?|eucalypts?\b/gi, 'eucalyptus gum trees with drooping grey-green leaves')
  .replace(/paperbarks?|melaleucas?/gi, 'gnarled, twisted Australian paperbark trees with thick shaggy cream-and-grey bark peeling in soft layers')
  .replace(/she-?oaks?|casuarinas?/gi, 'casuarina trees with fine drooping needle-like grey-green foliage')
  .replace(/piccabeen palms?/gi, 'slender rainforest palms')
  .replace(/(macdonnell ranges )?cycads?( palms?)?/gi, 'short stocky cycads, knee to head high, with a stiff crown of dark-green fern-like fronds springing from a rough black stump')
  .replace(/coastal heath(land)?/gi, 'low scrubby coastal heath of rounded grey-green bushes')
  .replace(/white-bellied sea[- ]eagles?/gi, 'a white-bellied sea eagle with a white head and chest and grey wings');
