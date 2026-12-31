// Use the same campus coordinates and palette on both sides of a door.
export const leafColor = `
        vLeaf=smoothstep(.42,1.7,vCampus.y);
        vec2 p = vCampus.xz;
        float canopy = .5+.25*sin(p.x*.53+p.y*.24)+.25*cos(p.y*.86-p.x*.08);
        float light = dot(c,vec3(.26,.6,.14));
        vec3 cold = mix(vec3(.57,.82,.74),vec3(.72,.89,.67),canopy);
        if(kind<1.5) {
          vec3 autumn=mix(vec3(1.3,.86,.28),vec3(2.21,.61,.17),canopy)*light;
          vec3 green=mix(c,light*vec3(.66,1.09,.57),.22);
          // Deep blue-green sprays retain more chlorophyll through autumn.
          float evergreen=smoothstep(.01,.095,c.b-.82*c.r);
          green=mix(green,autumn,uSeason.y*mix(.19,.78,canopy*vLeaf)*(1.-.89*evergreen));
          #ifdef USE_INSTANCING
            if(shape>=2.) green=mix(c,light*vec3(.57,1.13,.84),.22);
          #endif
          green=mix(green,cold*light,uSeason.z*.84);
          vColor.rgb = mix(green,green*vec3(1.24,1.09,1.08),uSeason.x);
        }else if(kind<3.5) {
          vec3 fresh = mix(vec3(.37,.81,.38),vec3(.77,1.06,.29),canopy);
          if(kind>2.5) fresh=mix(fresh,vec3(.97,1.36,.57),.69)*1.3;
          vec3 summer=fresh*light*mix(.72,1.09,uSeason.x);
          vec3 winter=cold*light*(kind>2.5?.88:.54);
          vColor.rgb = mix(mix(summer,c,uSeason.y),winter,uSeason.z);
        }else {
          vec3 foliage=mix(vec3(.104,.25,.08),vec3(.86,.27,.036),uSeason.y);
          vColor.rgb=mix(foliage*(.46+.69*light),c,uSeason.x);
          vColor.rgb=mix(vColor.rgb,vec3(.53,.61,.63),uSeason.z);
        }
`;
