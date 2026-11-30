# takeDrink: take a can from a fridge shelf with the palm-down top pinch.
can = look()
pad, R = top_grip(can)
move([task["front_x"], pad[1], pad[2] + 0.035], R, via=3)  # palm down at the fridge face, just above the can
move(offset(pad, dz=0.035), via=2)                    # in over the can
can = look(wrist=True)                                # closer look with the wrist camera
pad, R = top_grip(can)
move(offset(pad, dz=0.035))                           # correct the aim
move(pad, slow=True)                                  # down around its top
hold(0.3)                                             # let the arm settle
close_hand()
move(offset(pad, dz=0.04))                            # lift it off the shelf
move([task["front_x"], pad[1], pad[2] + 0.04], via=3) # pull it out of the fridge
move(task["carry"], via=2)
result = holding()
