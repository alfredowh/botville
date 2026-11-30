# serveDrink: set a held can down on the side table by the sofa.
spot = task["spot"]
carry_to(offset(spot, dz=0.10))                       # above the spot
carry_to(offset(spot, dz=0.004), slow=True)           # set it down
open_hand()
move(offset(pad(), dz=0.08))                          # open hand straight up
move(task["carry"])
result = not holding()
