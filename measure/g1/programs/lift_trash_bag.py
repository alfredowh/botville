# takeTrash: lift a full bag out of the kitchen bin by its tie, palm down.
bag = look()
pad, R = top_grip(bag)
move(task["ready"], R)                                 # palm down, above the bin
move(offset(pad, dz=0.08))                             # above the tie
bag = look(wrist=True)                                 # closer look with the wrist camera
pad, R = top_grip(bag)
move(offset(pad, dz=0.08))                             # correct the aim
move(pad, slow=True)                                   # around the tie
hold(0.3)                                              # let the arm settle
close_hand()
clear = task["bin_top"] + task["bag_h"] + 0.08         # tie height at which the bag clears the rim
move([pad[0], pad[1], clear], via=4, slow=True)        # lift straight up
hold(1.0)                                              # hold it there: a heavy bag sags
move([task["carry"][0] + 0.05, task["carry"][1], clear], via=2)
result = holding()
