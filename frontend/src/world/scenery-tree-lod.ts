// Distances are the last visible metre of each layer. The CPU includes
// one whole regroup step beyond either end of a transition. This also
// covers backing up or turning immediately before the next regroup.
export const regroup = 3;
export const crownRange = {
  satellite: 13,
  small: [0, 41, 60],
  large: [0, 62, 78],
  ridge: [0, 122, 166],
  cushion: 8,
  shrub: 11,
  lobe: [0, 19, 29],
  overlap: 13,
  leader: 20,
  tuft: 23,
  skirt: 16,
  fork: 13,
  hedge: [0, 12, 18],
  trunk: [0, 7, 18],
  limb: 12,
};

// The fractional part of a sprig's coverage stores its index prefix.
// Keep the integer atlas column and the bark tags unchanged.
export const skirtLayer = .125, forkLayer = .25, coreTag = 1.125;

const r = crownRange;
export const crownFade = `
  // Stagger neighbouring trees by up to one metre. Offset both ends
  // toward the overlap so neither layer outlives its CPU batch.
  float dist=distance(cameraPosition,centre);
  float stagger=.5+.5*bias;
  float d=dist+stagger;
  bool high=uModels>1.5;
  if(coverage>=2. || coverage< -1.5){
    // All three HD batches share the same inner tufts. Retract only
    // the suffix that will disappear at the next index limit.
    bool leader=shape==1. && size==3.;
    float layer=coverage<0. ? ${forkLayer} : fract(coverage);
    float edge=${r.tuft}.;
    if(size==1.) edge=coverage>=0. ? ${r.satellite}. : ${r.tuft}.;
    else if(leader && layer>0.) edge=${r.leader}.;
    else if(layer==${forkLayer}) edge=${r.fork}.;
    else if(layer==${skirtLayer}) edge=${r.skirt}.;
    canopyScale=1.-smoothstep(edge-5.,edge,d);
    if(coverage>=2.) vCoverage=floor(vCoverage);
  }else{
    // An unchanged central volume is shared by the two cheaper draws.
    // Only the rim, side lobes and fork withdraw at their boundary.
    float edge=high ? ${r.large[2]}. : ${r.large[1]}.;
    if(mod(trait.y,32.)>=16.) edge=high ? ${r.ridge[2]}. : ${r.ridge[1]}.;
    else if(size==1.) edge=${r.satellite}.;
    else if(size==2.) edge=high ? ${r.small[2]}. : ${r.small[1]}.;
    if(coverage!=${coreTag}){
      edge=high ? ${r.lobe[2]}. : (size==3. ? ${r.lobe[1]}. :
        (size==2. ? ${r.shrub}. : ${r.cushion}.));
    }
    canopyScale=1.-smoothstep(edge-max(4.,edge*.29),edge,d);
    if(high){
      canopyScale*=smoothstep(${r.overlap}.,${r.overlap + 5}.,dist-stagger);
    }
  }
  transformed*=canopyScale;
`;
