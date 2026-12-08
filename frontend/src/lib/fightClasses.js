// Job titles for the Head 2 Head easter egg on the ATF TV (tap the disco ball 3 times). Picked per
// tech in Admin → Technicians → Edit (saved as profile.fightClass). Each title has its own
// signature moves in components/HeadBrawl.jsx; techs with no title only fight with shop items.
export const FIGHT_CLASSES = [
  { id: 'body', label: 'Body Tech' },
  { id: 'paint', label: 'Painter' },
  { id: 'prep', label: 'Prepper' },
  { id: 'frame', label: 'Frame Tech' },
  { id: 'mech', label: 'Mechanic' },
  { id: 'detail', label: 'Detailer' },
  { id: 'estimator', label: 'Estimator' },
  { id: 'parts', label: 'Parts' },
]

export const fightClassLabel = (id) => FIGHT_CLASSES.find((c) => c.id === id)?.label || null
