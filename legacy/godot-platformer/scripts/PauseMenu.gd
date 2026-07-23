extends Control
class_name PauseMenu

var pause_panel
var resume_button
var restart_button
var reset_button
var quit_button
var is_paused = false

func _ready():
	# Wait a frame to ensure all nodes are ready
	await get_tree().process_frame
	
	# Get node references
	pause_panel = get_node("PausePanel")
	resume_button = get_node("PausePanel/VBoxContainer/ResumeButton")
	restart_button = get_node("PausePanel/VBoxContainer/RestartButton")
	reset_button = get_node("PausePanel/VBoxContainer/ResetButton")
	quit_button = get_node("PausePanel/VBoxContainer/QuitButton")
	
	# Hide pause menu initially
	if pause_panel:
		pause_panel.visible = false
	
	# Connect button signals with safety checks
	if resume_button:
		resume_button.pressed.connect(_on_resume_pressed)
	if restart_button:
		restart_button.pressed.connect(_on_restart_pressed)
	if reset_button:
		reset_button.pressed.connect(_on_reset_pressed)
	if quit_button:
		quit_button.pressed.connect(_on_quit_pressed)

func _input(event):
	if event.is_action_pressed("pause"):
		toggle_pause()
	elif event.is_action_pressed("reset"):
		_on_reset_pressed()

func toggle_pause():
	is_paused = !is_paused
	
	if is_paused:
		pause_game()
	else:
		unpause_game()

func pause_game():
	get_tree().paused = true
	if pause_panel:
		pause_panel.visible = true
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func unpause_game():
	get_tree().paused = false
	if pause_panel:
		pause_panel.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _on_resume_pressed():
	unpause_game()

func _on_restart_pressed():
	get_tree().paused = false
	get_tree().reload_current_scene()

func _on_reset_pressed():
	get_tree().paused = false
	get_tree().reload_current_scene()

func _on_quit_pressed():
	get_tree().quit() 