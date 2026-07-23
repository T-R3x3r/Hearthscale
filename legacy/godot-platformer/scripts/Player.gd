extends CharacterBody2D
class_name Player

@export var speed = 300.0
@export var jump_velocity = -400.0
@export var is_infinite_scroller_mode = false
@export var max_jump_velocity = -600.0  # Maximum jump velocity when held
@export var jump_charge_rate = 200.0  # How fast jump velocity increases per second

# Get the gravity from the project settings to be synced with RigidBody nodes.
var gravity = ProjectSettings.get_setting("physics/2d/default_gravity")

@onready var animated_sprite = $AnimatedSprite2D
@onready var coyote_timer = $CoyoteTimer
@onready var jump_buffer_timer = $JumpBufferTimer

var is_on_ground = false
var was_on_ground = false
var coyote_time = 0.1
var jump_buffer_time = 0.1
var jump_input_pressed = false
var jump_hold_time = 0.0
var is_jumping = false
var current_jump_velocity = 0.0

func _ready():
	# Set up timers
	coyote_timer.wait_time = coyote_time
	jump_buffer_timer.wait_time = jump_buffer_time
	
	# Ensure proper physics settings for better collision detection
	if is_infinite_scroller_mode:
		# Set up better collision detection
		set_physics_process_internal(true)
		# Ensure we have proper collision layers
		collision_layer = 1
		collision_mask = 1

func _physics_process(delta):
	# If in infinite scroller mode, don't handle movement here
	if is_infinite_scroller_mode:
		return
	
	# Add the gravity.
	if not is_on_floor():
		velocity.y += gravity * delta

	# Handle jump input
	if Input.is_action_just_pressed("jump"):
		jump_input_pressed = true
		jump_buffer_timer.start()
		jump_hold_time = 0.0
		is_jumping = false
	
	if Input.is_action_pressed("jump") and is_jumping:
		jump_hold_time += delta
		# Increase jump velocity while held
		current_jump_velocity = min(jump_velocity - (jump_charge_rate * jump_hold_time), max_jump_velocity)
		velocity.y = current_jump_velocity
	
	if Input.is_action_just_released("jump"):
		jump_input_pressed = false
		is_jumping = false

	# Handle jump with coyote time and jump buffering
	if (jump_buffer_timer.time_left > 0 and 
		(is_on_floor() or coyote_timer.time_left > 0)):
		velocity.y = jump_velocity
		current_jump_velocity = jump_velocity
		is_jumping = true
		jump_buffer_timer.stop()
		coyote_timer.stop()

	# Get the input direction and handle the movement/deceleration.
	var direction = Input.get_axis("move_left", "move_right")
	if direction:
		velocity.x = direction * speed
	else:
		velocity.x = move_toward(velocity.x, 0, speed)

	# Update ground state and coyote timer
	was_on_ground = is_on_ground
	is_on_ground = is_on_floor()
	
	if is_on_ground:
		coyote_timer.stop()
		is_jumping = false
	elif was_on_ground and not is_on_ground:
		coyote_timer.start()

	# Update animations
	update_animations(direction)

	move_and_slide()

func update_animations(direction):
	# Since we're using ColorRect, we don't need animations
	# The player visual is just a colored rectangle
	pass

func _on_coyote_timer_timeout():
	pass

func _on_jump_buffer_timer_timeout():
	jump_input_pressed = false

func collect_item(item_type: String, value: int):
	if item_type == "coin":
		print("Collected coin worth: ", value)
		# You can add coin counting logic here
		# For now, just print the collection 