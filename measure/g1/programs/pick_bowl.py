# pickDishes: pick a bowl from a table with the palm-down top pinch across its rim (ANTS grip D).
# Re-entrant: run again from the top (after a person handed control back), it skips what is done.
if not holding():
    bowl = look()
    grip, R = rim_grip(bowl["xyz"])
    move(task["ready"], R)                  # turn the hand palm down, raised in front of the body
    move(offset(grip, dz=0.08), R)          # above the rim
    bowl = look(wrist=True)                 # closer look with the wrist camera
    grip, R = rim_grip(bowl["xyz"])
    move(offset(grip, dz=0.08), R)          # correct the aim
    move(grip, slow=True)                   # straight down onto the rim
    hold(0.3)                               # let the arm settle
    close_hand()
    move(offset(grip, dz=0.10))             # lift
else:
    move(offset(pad(), dz=0.05))            # already held: lift it clear of the table
move(task["carry"], via=2)                  # back over the table edge to the carry pose
result = holding()
