# unloadDishes: take a bowl out of the pulled-out dishwasher rack.
bowl = look()
pad, R = rim_grip(bowl["xyz"])
move(task["ready"], R)                                 # palm down, above the rack
move(offset(pad, dz=0.08), via=2)                      # above the rim
bowl = look(wrist=True)                                # closer look with the wrist camera
pad, R = rim_grip(bowl["xyz"])
move(offset(pad, dz=0.08), R)                          # correct the aim
move(pad, slow=True)                                   # down onto the rim
hold(0.3)                                              # let the arm settle
close_hand()
move([pad[0], pad[1], task["wall_top"] + 0.07], via=2) # lift clear of the rack walls
move(task["carry"], via=2)
result = holding()
