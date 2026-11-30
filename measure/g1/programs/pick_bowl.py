# pickDishes: pick a bowl from a table with the palm-down top pinch across its rim (ANTS grip D).
bowl = look()
pad, R = rim_grip(bowl["xyz"])
move(task["ready"], R)                  # turn the hand palm down, raised in front of the body
move(offset(pad, dz=0.08), R)           # above the rim
bowl = look(wrist=True)                 # closer look with the wrist camera
pad, R = rim_grip(bowl["xyz"])
move(offset(pad, dz=0.08), R)           # correct the aim
move(pad, slow=True)                    # straight down onto the rim
hold(0.3)                               # let the arm settle
close_hand()
move(offset(pad, dz=0.10))              # lift
move(task["carry"], via=2)              # back over the table edge to the carry pose
result = holding()
