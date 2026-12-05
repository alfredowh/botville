# fillWater: fill the watering can at the sink with both hands: the right hand holds the can under
# the tap, the left hand pushes the tap's lever down until the can is full, then lets it spring back.
# Re-entrant: run again from the top (after a person handed control back), it skips what is done.
tap = task["tap"]                                       # where the water comes out
opening = task["opening"]                               # the can's fill opening, can frame
under = offset(tap, dx=-opening[0], dz=-opening[2] - 0.09)  # can base: the opening 9 cm under the outlet,
                                                        # the handle well clear of the tap's arm
if water() < task["fill_l"]:
    carry_to(offset(under, dx=-0.12, dz=0.03), via=2)   # in front of the tap, clear of the counter's edge
    carry_to(under, slow=True)                          # the opening under the outlet
    rest = left_pad()
    left_move([rest[0], task["lever"][1], task["lever"][2] + 0.08])  # left hand up, beside the counter
    left_move(offset(task["lever"], dz=0.04))           # above the lever
    left_move(offset(task["lever"], dz=-0.05), slow=True)   # push it down: the water runs
    hold((task["fill_l"] + 0.1 - water()) / task["flow_lps"])  # until the can is full
left_move(offset(task["lever"], dz=0.06))               # let go: the lever springs back, the water stops
left_move([pad()[0] - 0.25, task["lever"][1], task["lever"][2] + 0.08])  # back over the counter's edge
left_rest()                                             # and down to its side
carry_to(offset(under, dx=-0.12, dz=0.03))              # out from under the tap
move(task["carry"], via=2)
result = water()
