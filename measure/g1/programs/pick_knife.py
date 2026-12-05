# pickKnife: pick up the knife lying on the cutting board: a palm-down pinch across the middle of
# its handle, closing across it (look() says which way the knife points).
# Re-entrant: run again from the top (after a person handed control back), it skips what is done.
if not holding():
    knife = look()
    grip, R = top_grip(knife)               # the handle's middle, the pinch turned across it
    move(task["ready"], top_pinch())        # palm down, raised in front of the body
    move(offset(grip, dz=0.08), R, via=2)   # above the handle, turning the hand across it
    knife = look(wrist=True)                # closer look with the wrist camera
    grip, R = top_grip(knife)
    move(offset(grip, dz=0.08), R)          # correct the aim and the turn
    move(grip, slow=True)                   # down around the handle
    hold(0.3)                               # let the arm settle
    close_hand()
    move(offset(grip, dz=0.08))             # lift it off the board
else:
    move(offset(pad(), dz=0.05))            # already held: lift it clear
move(task["carry"], top_pinch(), via=2)     # back to the carry pose, the hand turned straight
result = holding()
