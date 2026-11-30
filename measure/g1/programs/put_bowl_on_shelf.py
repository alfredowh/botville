# putAwayDishes: put a held bowl onto a cabinet shelf, palm down above the rim.
spot = task["spot"]                                   # where the bowl's base should end up
carry_to(offset(spot, dx=-0.12, dz=0.05))             # in front of the shelf, the bowl just over the board edge
carry_to(offset(spot, dz=0.05), via=2)                # slide in above the board
carry_to(offset(spot, dz=0.012), slow=True)           # set it down
open_hand()
move(offset(pad(), dz=0.04))                          # lift the open hand off the rim
move(offset(pad(), dx=-0.20), via=2)                  # pull back out of the cabinet
result = not holding()
