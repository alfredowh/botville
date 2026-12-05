# loadDishes: put a held bowl into the pulled-out dishwasher rack.
# Re-entrant: run again from the top (after a person handed control back), it skips what is done.
spot = task["spot"]
if holding():
    carry_to(offset(spot, dz=task["wall_top"] - spot[2] + 0.04), via=2)  # above the rack, clear of its walls
    carry_to(offset(spot, dz=0.012), via=2, slow=True)              # down into the rack
    open_hand()
move(offset(pad(), dz=0.15), via=2)                                # open hand straight up
move(task["carry"], via=2)
result = not holding()
