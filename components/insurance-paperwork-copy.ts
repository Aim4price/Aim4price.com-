// Captions identify entries on a policy schedule. The wording of the actual policy controls.
export const coverCaptions: Record<string,string> = {
  'Comprehensive motor':'Motor section listed as comprehensive',
  'Agricultural motor':'Motor section for agricultural machinery',
  'Third party, fire & theft':'Motor section with fire and theft listed',
  'Third party only':'Liability to other parties',
  Accessories:'Separately listed vehicle extras',
  'Machinery damage':'Physical damage to listed machinery',
  'Machinery breakdown':'Breakdown of listed machinery',
  Theft:'Theft listed as a covered event',
  'Third-party liability':'Liability arising from the asset',
  'Plant & equipment':'Plant or equipment section',
  'Accidental damage':'Accidental damage listed on the schedule',
  'Goods in transit':'Goods while being transported',
  'Irrigation equipment':'Pivots, pumps or irrigation systems',
  'Storm & wind':'Storm or wind damage',
  'Electrical damage':'Electrical damage to the asset',
  'Tools & equipment':'Tools listed on the policy',
  'Portable all risks':'Portable items on the all-risks schedule',
  'Hull & equipment':'The vessel and its listed equipment',
  'Watercraft liability':'Liability arising from the vessel',
  'Transit cover':'The vessel while being transported',
  'Landowner liability':'Liability linked to ownership of the land',
  'Spread of fire liability':'Liability for fire spreading to other property',
  Buildings:'Structures listed on the schedule',
  'Fire & allied perils':'Fire and the perils named with it',
  'Storm damage':'Damage attributed to a storm',
  'Property owner liability':'Liability linked to the insured property',
  'Fixed improvements':'Permanent improvements on the property',
  'Tenant improvements':'Improvements made by the tenant',
  'Solar & power equipment':'Listed solar or power installations',
  'Stock damage':'Damage to stock held by the business',
  'Goods held in trust':'Stock held on someone else’s behalf',
  'Stored produce':'Produce held in storage',
  'Deterioration of stock':'Deterioration listed on the schedule',
  'Livestock mortality':'Death of insured livestock',
  'Livestock theft':'Theft of insured livestock',
  'Livestock transit':'Livestock during transport',
  'Electronic equipment':'Electronic items listed on the schedule',
  'Power surge':'Damage attributed to a power surge',
  Contents:'Contents at the insured premises',
  'Specified valuables':'Individually listed valuables',
};

export const agriculturalMotorLevelCopy = {
  subtitle:'Which level of agricultural motor cover does the schedule show for this asset?',
  captions:{
    Comprehensive:'The schedule lists comprehensive cover for this tractor',
    'Third party, fire & theft':'Liability, fire and theft cover',
    'Third party only':'Liability to other parties',
    'To confirm':'Check the level with the insurer',
  } as Record<string,string>,
};

export const listingCopy = {
  subtitle:'How does the insurer list this asset on the policy schedule?',
  captions: {
    Individually:'This asset has its own schedule entry',
    'Under a group':'Included under a group or blanket entry',
    Unknown:'Check the schedule before confirming',
  } as Record<string,string>,
};

export const termCopy = {
  basis:{subtitle:'How does the schedule describe the value or limit for this cover?',
    captions:{'Full value':'The full value declared for cover','First loss':'A stated first-loss limit',Other:'Another basis in the wording','To confirm':'Check the schedule with the insurer'}},
  scope:{subtitle:'Which items share this limit?',
    captions:{'This item':'Applies to this asset alone',Group:'Shared by a group of assets',Location:'Shared at one insured site'}},
  period:{subtitle:'Over what period does the limit apply?',
    captions:{'Per event':'Applies to each insured event','Per period':'Applies over the stated policy period',Other:'Another period in the schedule'}},
} satisfies Record<string,{subtitle:string;captions:Record<string,string>}>;
