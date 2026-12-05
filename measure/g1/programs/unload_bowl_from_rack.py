# unloadDishes: take a bowl out of the pulled-out dishwasher rack.
# Re-entrant: run again from the top (after a person handed control back), it skips what is done.
if not holding():
    bowl = look()
    grip, R = rim_grip(bowl["xyz"])
    move(task["ready"], R)                                  # palm down, above the rack
    move(offset(grip, dz=0.08), via=2)                      # above the rim
    bowl = look(wrist=True)                                 # closer look with the wrist camera
    grip, R = rim_grip(bowl["xyz"])
    move(offset(grip, dz=0.08), R)                          # correct the aim
    move(grip, slow=True)                                   # down onto the rim
    hold(0.3)                                               # let the arm settle
    close_hand()
    move([grip[0], grip[1], task["wall_top"] + 0.07], via=2)  # lift clear of the rack walls
else:
    move([pad()[0], pad()[1], task["wall_top"] + 0.07], via=2)  # already held: lift it clear
move(task["carry"], via=2)
result = holding()
